import { Request, Response } from 'express' // Trigger TS Recheck
import { prisma } from '../config/db'
import { sendPushNotification } from './notification.controller'
import { supabaseAdmin } from '../config/supabaseAdmin'
import { org_member_role, Prisma } from '@prisma/client'
import { clearSubCache } from '../middleware/subscription.middleware'
import {
  QUOTA_DEFAULTS,
  assertFamLinkQuota,
  assertMemberQuota,
  ensureWorkspaceQuota,
  getWorkspaceQuotaSummary,
  sendQuotaErrorIfApplicable
} from '../services/quota.service'

const isSuperAdminEmail = (email?: string | null): boolean => {
  if (!email) return false
  const env = process.env.ADMIN_EMAIL || 'generalrino@gmail.com'
  const list = env.split(',').map((e) => e.trim().toLowerCase())
  return list.includes(email.toLowerCase())
}

// 1. Membuat Organisasi Baru (Akses: Pengguna Premium / Head)
export async function createOrganization(req: Request, res: Response) {
  const userId = (req as any).user?.id
  const userEmail = (req as any).user?.email
  const { name, slug } = req.body

  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized user' })
  }

  if (!name || !slug) {
    return res.status(400).json({ error: 'Nama dan Slug organisasi wajib diisi' })
  }

  const isAdmin = isSuperAdminEmail(userEmail)

  try {
    // A. Cek batas workspace gratis: maksimal 2 workspace per user sebagai pembuat/ketua (non-superadmin)
    // User tetap bebas bergabung ke workspace lain sebagai member atau peran di bawah ketua.
    if (!isAdmin) {
      const ownedOrHeadCount = await prisma.organizations.count({
        where: {
          OR: [
            { owner_id: userId },
            {
              organization_members: {
                some: {
                  profile_id: userId,
                  role: 'head'
                }
              }
            }
          ]
        }
      })

      if (ownedOrHeadCount >= QUOTA_DEFAULTS.FREE_OWNED_WORKSPACE_LIMIT) {
        return res.status(403).json({
          error:
            `Akun gratis hanya dapat membuat maksimal ${QUOTA_DEFAULTS.FREE_OWNED_WORKSPACE_LIMIT} workspace sebagai Pembuat/Ketua. Anda tetap dapat bergabung ke workspace lain sebagai anggota atau pengurus.`,
          code: 'WORKSPACE_LIMIT_REACHED',
          quotaType: 'workspace_create',
          currentUsage: ownedOrHeadCount,
          limit: QUOTA_DEFAULTS.FREE_OWNED_WORKSPACE_LIMIT
        })
      }
    }

    // B. Buat organisasi, masukkan pembuat sebagai Head, dan inisialisasi kuota Freemium (30 member, 2 GB, 3 Fam Link)
    const organization = await prisma.$transaction(async (tx) => {
      const newOrg = await tx.organizations.create({
        data: {
          name,
          slug,
          owner_id: userId
        }
      })

      await tx.organization_members.create({
        data: {
          organization_id: newOrg.id,
          profile_id: userId,
          role: 'head'
        }
      })

      await ensureWorkspaceQuota(tx, newOrg.id)

      return newOrg
    })

    return res.status(201).json(organization)
  } catch (err: any) {
    console.error('Error creating organization:', err)
    if (err.code === 'P2002') {
      return res.status(400).json({ error: 'Slug organisasi sudah digunakan, harap pilih slug lain' })
    }
    return res.status(500).json({ error: err.message || 'Internal Server Error', details: err })
  }
}

// 2. Mengambil List Anggota Organisasi (Akses: Semua Anggota Terdaftar)
export async function getOrganizationMembers(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember

  if (!orgMemberContext) {
    return res.status(403).json({ error: 'Akses organisasi dibatasi' })
  }

  try {
    const members = await prisma.organization_members.findMany({
      where: {
        organization_id: orgMemberContext.organizationId
      },
      include: {
        profile: {
          select: {
            id: true,
            email: true,
            full_name: true,
            avatar_url: true
          }
        }
      },
      orderBy: {
        joined_at: 'asc'
      }
    })

    members.sort((a: any, b: any) => {
      const nameA = (a.profile?.full_name || a.profile?.email || '').toLowerCase();
      const nameB = (b.profile?.full_name || b.profile?.email || '').toLowerCase();
      return nameA.localeCompare(nameB);
    });

    // Vanish Mode: Admin dapat cek/kelola dashboard dan organisasi tanpa tercatat atau tampil sebagai anggota
    const org = await prisma.organizations.findUnique({
      where: { id: orgMemberContext.organizationId },
      select: { owner_id: true, is_edu: true }
    });

    const visibleMembers = members.filter((m: any) => {
      // Jika profil adalah admin, dan bukan pemilik murni dari non-edu org, sembunyikan dari daftar anggota
      if (isSuperAdminEmail(m.profile?.email)) {
        if (org?.is_edu || org?.owner_id !== m.profile_id) {
          return false;
        }
      }
      return true;
    });

    return res.status(200).json(visibleMembers)
  } catch (err) {
    console.error('Error fetching members:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 3. Menambahkan Anggota Baru (Akses: Hanya Head)
export async function addOrganizationMember(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  const { email, fullName, role } = req.body

  if (!orgMemberContext || (orgMemberContext.role !== 'head' && orgMemberContext.role !== 'vice_head')) {
    return res.status(403).json({ error: 'Akses ditolak: Hanya Ketua atau Wakil Ketua yang dapat mengelola anggota' })
  }

  if (!email || !fullName) {
    return res.status(400).json({ error: 'Email dan Nama Lengkap wajib diisi' })
  }

  const selectedRole = (role || 'member') as org_member_role

  // Proteksi: Role Head hanya boleh dipindahkan via Transfer Kepemilikan, tidak boleh ditambahkan langsung
  if (selectedRole === 'head') {
    return res.status(400).json({
      error: 'Peran Ketua tidak dapat ditambahkan langsung. Sebuah organisasi hanya memiliki 1 Ketua. Gunakan fitur Transfer Kepemilikan.'
    })
  }

  const validRoles: org_member_role[] = ['member', 'vice_head', 'sekretaris', 'bendahara', 'auditor']
  if (!validRoles.includes(selectedRole)) {
    return res.status(400).json({ error: 'Peran yang dipilih tidak valid' })
  }

  try {
    // 0. Pre-check kuota member sebelum membuat akun baru via Admin SDK agar tidak meninggalkan akun orphan
    await prisma.$transaction(async (tx) => {
      await assertMemberQuota(tx, orgMemberContext.organizationId, (req as any).user?.email)
    })

    // A. Cari apakah email sudah terdaftar di profiles
    let profile = await prisma.profiles.findFirst({
      where: { email }
    })

    let targetProfileId = profile?.id

    // B. Jika email belum terdaftar di profiles, buat akun Supabase Auth baru secara administratif
    if (!targetProfileId) {
      console.log(`[Admin SDK] Creating user for email: ${email}`)
      const defaultPassword = 'KitaAtur123!'
      const { data: adminUser, error: adminError } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: defaultPassword,
        email_confirm: true,
        user_metadata: {
          full_name: fullName
        }
      })

      if (adminError || !adminUser.user) {
        console.error('[Admin SDK Error]:', adminError)
        return res.status(500).json({ error: 'Gagal membuat akun member baru via Admin SDK' })
      }

      targetProfileId = adminUser.user.id
      
      // Tunggu split-second untuk trigger sinkronisasi profil selesai di DB
      let retries = 5
      while (retries > 0) {
        profile = await prisma.profiles.findUnique({
          where: { id: targetProfileId }
        })
        if (profile) break
        await new Promise((resolve) => setTimeout(resolve, 300))
        retries--
      }
    }

    // C. Cek apakah user sudah tergabung dalam organisasi ini
    const existingMember = await prisma.organization_members.findUnique({
      where: {
        organization_id_profile_id: {
          organization_id: orgMemberContext.organizationId,
          profile_id: targetProfileId!
        }
      }
    })

    if (existingMember) {
      return res.status(400).json({ error: 'Pengguna tersebut sudah tergabung dalam organisasi ini' })
    }

    // D. Hubungkan user ke organisasi secara atomik sambil memverifikasi hard limit kuota member
    const newMemberRelation = await prisma.$transaction(async (tx) => {
      await assertMemberQuota(tx, orgMemberContext.organizationId, (req as any).user?.email)
      return tx.organization_members.create({
        data: {
          organization_id: orgMemberContext.organizationId,
          profile_id: targetProfileId!,
          role: selectedRole
        },
        include: {
          profile: {
            select: {
              id: true,
              email: true,
              full_name: true
            }
          }
        }
      })
    })

    // Kirim notifikasi
    const orgInfo = await prisma.organizations.findUnique({
      where: { id: orgMemberContext.organizationId }
    })
    
    if (orgInfo) {
      await sendPushNotification(
        targetProfileId,
        'Selamat Datang',
        `Anda telah ditambahkan ke workspace ${orgInfo.name}.`,
        `/org/${orgInfo.slug}`
      )
    }

    return res.status(201).json(newMemberRelation)
  } catch (err) {
    if (sendQuotaErrorIfApplicable(res, err)) return
    console.error('Error adding organization member:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 4. Mengubah Role Anggota (Akses: Hanya Head)
export async function updateMemberRole(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  const { memberProfileId } = req.params
  const { role } = req.body

  if (!orgMemberContext || (orgMemberContext.role !== 'head' && orgMemberContext.role !== 'vice_head')) {
    return res.status(403).json({ error: 'Akses ditolak: Hanya Ketua atau Wakil Ketua yang dapat mengelola anggota' })
  }

  if (!role) {
    return res.status(400).json({ error: 'Field role wajib dikirimkan' })
  }

  const selectedRole = role as org_member_role
  const validRoles: org_member_role[] = ['head', 'vice_head', 'sekretaris', 'bendahara', 'auditor', 'member']
  if (!validRoles.includes(selectedRole)) {
    return res.status(400).json({ error: 'Peran anggota tidak valid' })
  }

  try {
    // A. Pastikan yang diubah bukan akun Head itu sendiri
    const targetMember = await prisma.organization_members.findUnique({
      where: {
        organization_id_profile_id: {
          organization_id: orgMemberContext.organizationId,
          profile_id: memberProfileId
        }
      }
    })

    if (!targetMember) {
      return res.status(404).json({ error: 'Anggota tidak ditemukan di organisasi ini' })
    }

    if (targetMember.profile_id === (req as any).user?.id) {
      return res.status(400).json({ error: 'Anda tidak dapat mengubah role Anda sendiri' })
    }

    if (targetMember.role === 'head') {
      return res.status(403).json({ error: 'Tidak dapat mengubah role Ketua organisasi' })
    }

    if (orgMemberContext.role === 'vice_head' && targetMember.role === 'vice_head') {
      return res.status(403).json({ error: 'Akses ditolak: Wakil Ketua tidak dapat mengubah role sesama Wakil Ketua' })
    }

    // B. Update role keanggotaan
    if (selectedRole === 'head') {
      // Hanya Head (Pemilik Organisasi) yang dapat mentransfer kepemilikan
      if (orgMemberContext.role !== 'head') {
        return res.status(403).json({ error: 'Akses ditolak: Hanya Ketua (Pemilik Organisasi) yang dapat memindahkan kepemilikan organisasi' })
      }
      // Logika Transfer Kepemilikan
      const transaction = await prisma.$transaction([
        // 1. Update owner_id di tabel organizations
        prisma.organizations.update({
          where: { id: orgMemberContext.organizationId },
          data: { owner_id: memberProfileId }
        }),
        // 2. Turunkan Head saat ini menjadi Member biasa
        prisma.organization_members.update({
          where: {
            organization_id_profile_id: {
              organization_id: orgMemberContext.organizationId,
              profile_id: (req as any).user?.id
            }
          },
          data: { role: 'member' }
        }),
        // 3. Naikkan anggota yang dipilih menjadi Head
        prisma.organization_members.update({
          where: {
            organization_id_profile_id: {
              organization_id: orgMemberContext.organizationId,
              profile_id: memberProfileId
            }
          },
          data: { role: 'head' },
          include: {
            profile: {
              select: {
                full_name: true,
                email: true
              }
            }
          }
        })
      ])
      
      const org = await prisma.organizations.findUnique({ where: { id: orgMemberContext.organizationId } })
      if (org) {
        sendPushNotification(memberProfileId, 'Peran Diperbarui', `Peran Anda di ${org.name} telah diubah menjadi Head.`, `/org/${org.slug}`)
      }
      return res.status(200).json(transaction[1])
    } else {
      // Update role biasa
      const updatedMember = await prisma.organization_members.update({
        where: {
          organization_id_profile_id: {
            organization_id: orgMemberContext.organizationId,
            profile_id: memberProfileId
          }
        },
        data: {
          role: selectedRole
        },
        include: {
          profile: {
            select: {
              full_name: true,
              email: true
            }
          }
        }
      })
      
      const org = await prisma.organizations.findUnique({ where: { id: orgMemberContext.organizationId } })
      if (org) {
        sendPushNotification(memberProfileId, 'Peran Diperbarui', `Peran Anda di ${org.name} telah diubah menjadi ${selectedRole}.`, `/org/${org.slug}`)
      }
      return res.status(200).json(updatedMember)
    }
  } catch (err) {
    console.error('Error updating member role:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 5. Mendapatkan target organisasi (goals)
export async function getOrgGoals(req: any, res: Response) {
  const orgMemberContext = req.orgMember
  if (!orgMemberContext) {
    return res.status(403).json({ error: 'Bukan anggota organisasi' })
  }

  try {
    const goals = await prisma.goals.findMany({
      where: {
        organization_id: orgMemberContext.organizationId
      },
      orderBy: {
        created_at: 'desc'
      }
    })

    const currentDate = new Date();
    const firstDayOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
    const lastDayOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0, 23, 59, 59, 999);

    const budgetCategories = goals
      .filter((g) => g.type === 'budget' && g.budget_category)
      .map((g) => g.budget_category as string);

    const expenseMap = new Map<string, any>();
    if (budgetCategories.length > 0) {
      const expenses = await prisma.financial_records.groupBy({
        by: ['category'],
        where: {
          organization_id: orgMemberContext.organizationId,
          type: 'expense',
          category: { in: budgetCategories },
          transaction_date: {
            gte: firstDayOfMonth,
            lte: lastDayOfMonth
          }
        },
        _sum: {
          amount: true
        }
      });
      for (const item of expenses) {
        if (item.category) {
          expenseMap.set(item.category, item._sum.amount || 0);
        }
      }
    }

    const enhancedGoals = goals.map((goal) => {
      if (goal.type === 'budget' && goal.budget_category) {
        return {
          ...goal,
          current_amount: expenseMap.get(goal.budget_category) || 0
        };
      }
      return goal;
    });

    return res.status(200).json(enhancedGoals)
  } catch (err) {
    console.error('Error fetching org goals:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 5A. Membuat target organisasi (goals) baru
export async function createOrgGoal(req: any, res: Response) {
  const orgMemberContext = req.orgMember
  const userId = req.user?.id
  const { title, description, target_amount, type, budget_category, period, deadline } = req.body

  if (!orgMemberContext || orgMemberContext.role !== 'bendahara') {
    return res.status(403).json({ error: 'Akses ditolak: Hanya Bendahara yang dapat membuat target tabungan/anggaran' })
  }

  if (!title || !target_amount) {
    return res.status(400).json({ error: 'Field title dan target_amount wajib diisi' })
  }

  try {
    const newGoal = await prisma.goals.create({
      data: {
        organization_id: orgMemberContext.organizationId,
        profile_id: userId,
        title,
        description,
        target_amount: new Prisma.Decimal(target_amount),
        type: type || 'saving',
        budget_category: budget_category || null,
        period: period || 'monthly',
        deadline: deadline ? new Date(deadline) : null
      }
    })

    return res.status(201).json(newGoal)
  } catch (err) {
    console.error('Error creating org goal:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 5B. Menghapus target organisasi (goals)
export async function deleteOrgGoal(req: any, res: Response) {
  const orgMemberContext = req.orgMember
  const { goalId } = req.params

  if (!orgMemberContext || orgMemberContext.role !== 'bendahara') {
    return res.status(403).json({ error: 'Akses ditolak: Hanya Bendahara yang dapat menghapus target' })
  }

  try {
    const targetGoal = await prisma.goals.findUnique({
      where: { id: goalId }
    })

    if (!targetGoal || targetGoal.organization_id !== orgMemberContext.organizationId) {
      return res.status(404).json({ error: 'Target tidak ditemukan' })
    }

    await prisma.goals.delete({
      where: { id: goalId }
    })

    return res.status(200).json({ success: true, message: 'Target berhasil dihapus' })
  } catch (err) {
    console.error('Error deleting org goal:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 5C. Menambah progress target tabungan
export async function addGoalProgress(req: any, res: Response) {
  const orgMemberContext = req.orgMember
  const userId = req.user?.id
  const { goalId } = req.params
  const { amount, source, description } = req.body

  if (!orgMemberContext || orgMemberContext.role !== 'bendahara') {
    return res.status(403).json({ error: 'Akses ditolak: Hanya Bendahara yang dapat menambah progress target' })
  }

  if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
    return res.status(400).json({ error: 'Nominal tidak valid' })
  }

  try {
    const targetGoal = await prisma.goals.findUnique({
      where: { id: goalId }
    })

    if (!targetGoal || targetGoal.organization_id !== orgMemberContext.organizationId) {
      return res.status(404).json({ error: 'Target tidak ditemukan' })
    }

    if (targetGoal.type !== 'saving') {
      return res.status(400).json({ error: 'Hanya target tabungan yang bisa diisi saldo' })
    }

    // Jika sumber dari kas, buat financial record
    if (source === 'kas') {
      await prisma.financial_records.create({
        data: {
          organization_id: orgMemberContext.organizationId,
          profile_id: userId,
          amount: new Prisma.Decimal(amount),
          type: 'expense',
          category: 'Alokasi Target',
          description: `Alokasi untuk target: ${targetGoal.title}`,
          transaction_date: new Date()
        }
      })
    }

    // Buat riwayat aliran dana target
    await prisma.goal_transactions.create({
      data: {
        goal_id: goalId,
        profile_id: userId,
        amount: new Prisma.Decimal(amount),
        source: source,
        description: description || null
      }
    })

    // Update goal current_amount
    const updatedGoal = await prisma.goals.update({
      where: { id: goalId },
      data: {
        current_amount: {
          increment: new Prisma.Decimal(amount)
        }
      }
    })

    return res.status(200).json(updatedGoal)
  } catch (err) {
    console.error('Error adding goal progress:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 5D. Mendapatkan riwayat transaksi target tabungan 
export async function getGoalTransactions(req: any, res: Response) {
  const orgMemberContext = req.orgMember
  const { goalId } = req.params

  if (!orgMemberContext) {
    return res.status(403).json({ error: 'Akses ditolak: Anda bukan anggota organisasi ini' })
  }

  try {
    const targetGoal = await prisma.goals.findUnique({
      where: { id: goalId },
      select: { id: true, organization_id: true }
    })

    if (!targetGoal || targetGoal.organization_id !== orgMemberContext.organizationId) {
      return res.status(404).json({ error: 'Target tidak ditemukan' })
    }

    const limit = req.query.limit ? parseInt(req.query.limit as string) : 50

    const transactions = await (prisma as any).goal_transactions.findMany({
      where: { goal_id: goalId },
      orderBy: { created_at: 'desc' },
      take: limit,
      include: {
        profile: {
          select: {
            full_name: true,
            email: true
          }
        }
      }
    })

    return res.status(200).json(transactions)
  } catch (err) {
    console.error('Error fetching goal transactions:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// E5. Mengelola Dana Target Tabungan (Catat Pengeluaran, Pindah Kas, Pindah Target Lain)
export async function manageGoalFunds(req: any, res: Response) {
  // Trigger TS language server reload
  const orgMemberContext = req.orgMember
  const { goalId } = req.params
  const { action, amount, description, destination_goal_id } = req.body
  const userId = req.user?.id

  if (!orgMemberContext || orgMemberContext.role !== 'bendahara') {
    return res.status(403).json({ error: 'Hanya Bendahara yang dapat mengelola dana target' })
  }

  if (!amount || amount <= 0) {
    return res.status(400).json({ error: 'Jumlah harus lebih besar dari 0' })
  }

  try {
    const sourceGoal = await prisma.goals.findUnique({
      where: { id: goalId }
    })

    if (!sourceGoal || sourceGoal.organization_id !== orgMemberContext.organizationId) {
      return res.status(404).json({ error: 'Target sumber tidak ditemukan' })
    }

    if (Number(sourceGoal.current_amount) < Number(amount)) {
      return res.status(400).json({ error: 'Saldo target tidak mencukupi untuk tindakan ini' })
    }

    // Gunakan transaksi database untuk memastikan data konsisten
    await prisma.$transaction(async (tx) => {
      // 1. Kurangi saldo target sumber
      await tx.goals.update({
        where: { id: goalId },
        data: { current_amount: { decrement: amount } }
      })

      if (action === 'expense') {
        // Catat sebagai pengeluaran target
        await tx.goal_transactions.create({
          data: {
            goal_id: goalId,
            profile_id: userId,
            amount: new Prisma.Decimal(amount),
            type: 'expense',
            source: 'target',
            description: description || 'Pengeluaran dari target'
          } as any
        })
      } else if (action === 'transfer_kas') {
        // Pindahkan ke Kas (Catat di target sebagai transfer out)
        await tx.goal_transactions.create({
          data: {
            goal_id: goalId,
            profile_id: userId,
            amount: new Prisma.Decimal(amount),
            type: 'transfer_out',
            source: 'target',
            description: description || 'Ditarik kembali ke Kas Utama'
          } as any
        })

        // Masukkan ke financial_records sebagai Pemasukan (Pencairan Target)
        await tx.financial_records.create({
          data: {
            organization_id: orgMemberContext.organizationId,
            profile_id: userId,
            amount: new Prisma.Decimal(amount),
            type: 'income',
            category: 'Pencairan Target',
            description: description || `Pencairan dari target: ${sourceGoal.title}`,
            transaction_date: new Date()
          }
        })
      } else if (action === 'transfer_goal') {
        // Pindahkan ke Target Lain
        if (!destination_goal_id) {
          throw new Error('ID target tujuan harus diisi')
        }

        const destGoal = await tx.goals.findUnique({
          where: { id: destination_goal_id }
        })

        if (!destGoal || destGoal.organization_id !== orgMemberContext.organizationId) {
          throw new Error('Target tujuan tidak valid')
        }

        // Catat transfer keluar di target sumber
        await tx.goal_transactions.create({
          data: {
            goal_id: goalId,
            profile_id: userId,
            amount: new Prisma.Decimal(amount),
            type: 'transfer_out',
            source: 'target',
            description: description || `Dipindahkan ke target: ${destGoal.title}`
          } as any
        })

        // Tambah saldo target tujuan
        await tx.goals.update({
          where: { id: destination_goal_id },
          data: { current_amount: { increment: amount } }
        })

        // Catat transfer masuk di target tujuan
        await tx.goal_transactions.create({
          data: {
            goal_id: destination_goal_id,
            profile_id: userId,
            amount: new Prisma.Decimal(amount),
            type: 'income',
            source: 'target',
            description: description || `Pindahan dari target: ${sourceGoal.title}`
          } as any
        })
      } else {
        throw new Error('Aksi tidak valid')
      }
    })

    return res.status(200).json({ message: 'Pengelolaan dana target berhasil' })
  } catch (err: any) {
    console.error('Error managing goal funds:', err)
    return res.status(500).json({ error: err.message || 'Internal Server Error' })
  }
}
// 6. Mendapatkan daftar organisasi milik pengguna yang sedang login (Workspace Switcher)
export async function getMyOrganizations(req: Request, res: Response) {
  const userId = (req as any).user?.id

  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized user' })
  }

  try {
    const myOrgs = await prisma.organization_members.findMany({
      where: {
        profile_id: userId
      },
      include: {
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
            logo_url: true,
            is_edu: true,
            _count: {
              select: {
                school_links_as_school: true
              }
            }
          }
        }
      },
      orderBy: {
        joined_at: 'asc'
      }
    })

    // Format respons agar lebih rapi (mengangkat data organization ke atas)
    const formattedOrgs = myOrgs.map((member: any) => ({
      role: member.role,
      joined_at: member.joined_at,
      ...member.organization
    }))

    return res.status(200).json(formattedOrgs)
  } catch (err) {
    console.error('Error fetching user organizations:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}
// 7. Mendapatkan Pengaturan Organisasi (Akses: Semua Anggota)
export async function getOrganizationSettings(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember

  if (!orgMemberContext) {
    return res.status(403).json({ error: 'Akses organisasi dibatasi' })
  }

  try {
    let result;
    try {
      // Coba query dengan kolom Edu, Nama, Logo, & Periode Kas
      result = await prisma.$queryRawUnsafe<any[]>(
        `SELECT id, name, slug, logo_url, dues_target_amount, dues_presets, dues_start_period, dues_end_period, custom_fields_schema, is_edu, edu_pin FROM public.organizations WHERE id = $1::uuid`,
        orgMemberContext.organizationId
      )
    } catch (columnErr) {
      // Fallback ke skema lama jika kolom belum ada
      result = await prisma.$queryRawUnsafe<any[]>(
        `SELECT id, name, slug, logo_url, dues_target_amount, dues_presets, custom_fields_schema FROM public.organizations WHERE id = $1::uuid`,
        orgMemberContext.organizationId
      )
    }

    if (!result || result.length === 0) {
      return res.status(404).json({ error: 'Organisasi tidak ditemukan' })
    }

    const userEmail = (req as any).user?.email
    const isAdmin = isSuperAdminEmail(userEmail)
    const effectiveRole = isAdmin ? 'head' : (orgMemberContext.role || 'member')

    return res.status(200).json({
      ...result[0],
      currentUserRole: effectiveRole,
      role: effectiveRole,
      is_owner: effectiveRole === 'head',
      is_admin: isAdmin
    })
  } catch (err) {
    console.error('Error fetching org settings:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 7b. Mengupdate Profil Organisasi (Akses: Head & Wakil Ketua)
export async function updateOrganization(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  const { name, logo_url, is_edu, edu_pin } = req.body

  if (!orgMemberContext || (orgMemberContext.role !== 'head' && orgMemberContext.role !== 'vice_head')) {
    return res.status(403).json({ error: 'Akses ditolak: Hanya Ketua atau Wakil Ketua yang dapat mengubah profil organisasi' })
  }

  if (!name || name.trim() === '') {
    return res.status(400).json({ error: 'Nama organisasi tidak boleh kosong' })
  }

  if (is_edu !== undefined && is_edu === true) {
    const userEmail = (req as any).user?.email
    const userId = (req as any).user?.id
    if (!isSuperAdminEmail(userEmail)) {
      const subs = await prisma.subscriptions.findMany({
        where: { profile_id: userId, status: 'active' }
      })
      const hasSchool = subs.some((s: any) => s.plan_type.toLowerCase().includes('school') || s.plan_type.toLowerCase().includes('edu'))
      if (!hasSchool) {
        return res.status(403).json({ error: 'Akses ditolak: Anda membutuhkan langganan Paket School untuk mengaktifkan fitur ini.' })
      }
    }
  }

  try {
    let updatedOrg;
    try {
      updatedOrg = await prisma.organizations.update({
        where: { id: orgMemberContext.organizationId },
        data: {
          name,
          logo_url: logo_url || null,
          is_edu: is_edu !== undefined ? is_edu : undefined,
          edu_pin: edu_pin !== undefined ? edu_pin : undefined
        }
      })
    } catch (columnErr) {
      // Fallback jika database belum ada kolom is_edu (db push gagal sebelumnya)
      // Gunakan executeRawUnsafe agar Prisma Client tidak otomatis me-return SELECT is_edu
      await prisma.$executeRawUnsafe(
        `UPDATE public.organizations SET name = $1, logo_url = $2 WHERE id = $3::uuid`,
        name, logo_url || null, orgMemberContext.organizationId
      )
      updatedOrg = { 
        id: orgMemberContext.organizationId, 
        name, 
        logo_url 
      }
    }

    return res.status(200).json({ message: 'Profil organisasi berhasil diperbarui', org: updatedOrg })
  } catch (err) {
    console.error('Error updating org profile:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 8. Menyimpan Pengaturan Organisasi (Akses: Head & Bendahara)
export async function updateOrganizationSettings(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  const { dues_target_amount, dues_presets, dues_start_period, dues_end_period } = req.body

  if (!orgMemberContext || (orgMemberContext.role !== 'bendahara' && orgMemberContext.role !== 'head' && orgMemberContext.role !== 'vice_head')) {
    return res.status(403).json({ error: 'Akses ditolak: Hanya Pengurus (Ketua atau Bendahara) yang dapat mengubah pengaturan iuran' })
  }

  try {
    // Menggunakan executeRaw untuk menghindari error Prisma Schema
    await prisma.$executeRawUnsafe(
      `UPDATE public.organizations 
       SET dues_target_amount = $1, 
           dues_presets = $2, 
           dues_start_period = $3, 
           dues_end_period = $4 
       WHERE id = $5::uuid`,
      dues_target_amount || null,
      dues_presets || null,
      dues_start_period || null,
      dues_end_period || null,
      orgMemberContext.organizationId
    )

    return res.status(200).json({
      dues_target_amount: dues_target_amount || null,
      dues_presets: dues_presets || null,
      dues_start_period: dues_start_period || null,
      dues_end_period: dues_end_period || null
    })
  } catch (err) {
    console.error('Error updating org settings:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// F3. Ubah Skema Data Tambahan Anggota (Head & Wakil Ketua)
export async function updateOrgCustomFields(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  const { custom_fields_schema } = req.body

  if (!orgMemberContext || (orgMemberContext.role !== 'head' && orgMemberContext.role !== 'vice_head')) {
    return res.status(403).json({ error: 'Akses ditolak: Hanya Ketua atau Wakil Ketua yang dapat mengubah skema data tambahan' })
  }

  try {
    await prisma.$executeRawUnsafe(
      `UPDATE public.organizations SET custom_fields_schema = $1::jsonb WHERE id = $2::uuid`,
      custom_fields_schema ? JSON.stringify(custom_fields_schema) : null,
      orgMemberContext.organizationId
    )

    return res.status(200).json({
      success: true,
      custom_fields_schema
    })
  } catch (err) {
    console.error('Error updating custom fields schema:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// F4. Update Data Tambahan Anggota (Diri sendiri atau Head)
export async function updateMemberCustomData(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  const { memberProfileId } = req.params
  const { custom_data } = req.body
  const currentUserId = (req as any).user.id

  if (!orgMemberContext) return res.status(401).json({ error: 'Unauthorized' })

  // Bisa diedit oleh Head, Vice Head, Sekretaris, atau pemilik data itu sendiri
  if (orgMemberContext.role !== 'head' && orgMemberContext.role !== 'vice_head' && orgMemberContext.role !== 'sekretaris' && currentUserId !== memberProfileId) {
    return res.status(403).json({ error: 'Akses ditolak: Anda hanya dapat mengubah data Anda sendiri' })
  }

  try {
    await prisma.$executeRawUnsafe(
      `UPDATE public.organization_members SET custom_data = $1::jsonb WHERE organization_id = $2::uuid AND profile_id = $3::uuid`,
      custom_data ? JSON.stringify(custom_data) : null,
      orgMemberContext.organizationId,
      memberProfileId
    )

    return res.status(200).json({
      success: true,
      message: 'Data berhasil diperbarui'
    })
  } catch (err) {
    console.error('Error updating member custom data:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 6. Keluar dari Organisasi (Meninggalkan Workspace Mandiri)
export async function leaveOrganization(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember;

  if (!orgMemberContext) {
    return res.status(403).json({ error: 'Akses ditolak' });
  }

  try {
    const orgId = orgMemberContext.organizationId;
    const profileId = (req as any).user?.id;

    if (!profileId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // Cek apakah user adalah owner
    const org = await prisma.organizations.findUnique({
      where: { id: orgId }
    });

    if (org?.owner_id === profileId) {
      return res.status(400).json({ error: 'Anda adalah Pemilik (Owner) workspace ini. Anda tidak dapat keluar begitu saja. Silakan transfer kepemilikan atau hapus workspace ini.' });
    }

    // Jika bukan owner, hapus dari organization_members
    await prisma.organization_members.delete({
      where: {
        organization_id_profile_id: {
          organization_id: orgId,
          profile_id: profileId
        }
      }
    });

    return res.status(200).json({
      success: true,
      message: 'Anda berhasil keluar dari organisasi.'
    });
  } catch (err) {
    console.error('Error leaving organization:', err);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

// 7. Cari Organisasi (Untuk Kolaborasi Agenda dll)
export async function searchOrgs(req: Request, res: Response) {
  const q = req.query.q as string
  if (!q || q.length < 2) {
    return res.status(200).json([])
  }

  try {
    const orgs = await prisma.organizations.findMany({
      where: {
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { slug: { contains: q, mode: 'insensitive' } }
        ]
      },
      select: {
        id: true,
        name: true,
        slug: true,
        logo_url: true
      },
      take: 10
    })

    return res.status(200).json(orgs)
  } catch (err) {
    console.error('Error searching orgs:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}


// 7. Invite Link Features

// Generate random invite code (e.g. 10 chars)
function generateInviteCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  let result = ''
  for (let i = 0; i < 10; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

// 7A. Ambil atau Buat Invite Code (Akses: Head/Sekretaris)
export async function getInviteCode(req: any, res: Response) {
  const orgMemberContext = req.orgMember

  try {
    const org = await prisma.organizations.findUnique({
      where: { id: orgMemberContext.organizationId },
      select: { invite_code: true }
    })

    if (!org) return res.status(404).json({ error: 'Organisasi tidak ditemukan' })

    if (org.invite_code) {
      return res.status(200).json({ success: true, invite_code: org.invite_code })
    }

    // Jika belum punya invite_code, buatkan
    const newCode = generateInviteCode()
    await prisma.organizations.update({
      where: { id: orgMemberContext.organizationId },
      data: { invite_code: newCode }
    })

    return res.status(200).json({ success: true, invite_code: newCode })
  } catch (err) {
    console.error('Error getting invite code:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 7B. Reset Invite Code (Akses: Head/Sekretaris)
export async function resetInviteCode(req: any, res: Response) {
  const orgMemberContext = req.orgMember

  try {
    const newCode = generateInviteCode()
    await prisma.organizations.update({
      where: { id: orgMemberContext.organizationId },
      data: { invite_code: newCode }
    })

    return res.status(200).json({ success: true, invite_code: newCode, message: 'Link invite berhasil direset' })
  } catch (err) {
    console.error('Error resetting invite code:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 7C. Ambil Data Org Berdasarkan Invite Code (Public)
export async function getOrgByInviteCode(req: Request, res: Response) {
  const { code } = req.params
  if (!code) return res.status(400).json({ error: 'Invite code diperlukan' })

  try {
    const org = await prisma.organizations.findUnique({
      where: { invite_code: code },
      select: {
        id: true,
        name: true,
        slug: true,
        logo_url: true,
        custom_fields_schema: true
      }
    })

    if (!org) {
      return res.status(404).json({ error: 'Link invite tidak valid atau sudah kadaluarsa' })
    }

    return res.status(200).json({ success: true, organization: org })
  } catch (err) {
    console.error('Error fetching org by invite code:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 7D. Bergabung ke Organisasi via Invite Code (Require Auth)
export async function joinOrganization(req: any, res: Response) {
  const userId = req.user?.id
  const { invite_code } = req.body

  if (!userId) return res.status(401).json({ error: 'Unauthorized' })
  if (!invite_code || typeof invite_code !== 'string' || !/^[a-zA-Z0-9_-]{4,40}$/.test(invite_code.trim())) {
    return res.status(400).json({ error: 'Format link invite tidak valid' })
  }

  const cleanInviteCode = invite_code.trim()

  try {
    const org = await prisma.organizations.findUnique({
      where: { invite_code: cleanInviteCode }
    })

    if (!org) {
      return res.status(404).json({ error: 'Link invite tidak valid' })
    }

    // Cek apakah user sudah menjadi anggota
    const existingMember = await prisma.organization_members.findUnique({
      where: {
        organization_id_profile_id: {
          organization_id: org.id,
          profile_id: userId
        }
      }
    })

    if (existingMember) {
      return res.status(200).json({ 
        success: true, 
        message: 'Anda sudah menjadi anggota organisasi ini',
        organization: org
      })
    }

    // Sanitasi data custom_data untuk menangkal injeksi payload script
    let sanitizedCustomData: Record<string, string> | null = null
    if (req.body.custom_data && typeof req.body.custom_data === 'object' && !Array.isArray(req.body.custom_data)) {
      sanitizedCustomData = {}
      const entries = Object.entries(req.body.custom_data)
      // Batasi maksimal 20 field untuk mencegah payload bloating DoS
      if (entries.length > 20) {
        return res.status(400).json({ error: 'Jumlah data tambahan melebihi batas yang diizinkan' })
      }
      for (const [key, val] of entries) {
        if (typeof key === 'string' && key.length <= 60 && typeof val === 'string') {
          sanitizedCustomData[key] = val.replace(/<[^>]*>?/gm, '').trim().substring(0, 200)
        }
      }
    }

    // Tambahkan user sebagai anggota secara atomik dengan pengecekan hard limit member
    await prisma.$transaction(async (tx) => {
      await assertMemberQuota(tx, org.id, req.user?.email)
      await tx.$executeRawUnsafe(
        `INSERT INTO public.organization_members (organization_id, profile_id, role, custom_data) VALUES ($1::uuid, $2::uuid, 'member', $3::jsonb)`,
        org.id,
        userId,
        sanitizedCustomData ? JSON.stringify(sanitizedCustomData) : null
      )
    })

    // Kirim notifikasi ke Head(s) dan Sekretaris
    const joiner = await prisma.profiles.findUnique({ where: { id: userId } })
    const admins = await prisma.organization_members.findMany({
      where: { 
        organization_id: org.id, 
        role: { in: ['head', 'sekretaris'] } 
      },
      select: { profile_id: true }
    })
    
    if (joiner && admins.length > 0) {
      for (const admin of admins) {
        // Jangan kirim notifikasi jika admin yang join (misal bug/owner)
        if (admin.profile_id !== userId) {
          await sendPushNotification(
            admin.profile_id,
            'Anggota Baru Bergabung',
            `${joiner.full_name || 'Seseorang'} telah bergabung ke workspace ${org.name}.`,
            `/org/${org.slug}/members`
          )
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Berhasil bergabung ke organisasi',
      organization: org
    })
  } catch (err) {
    if (sendQuotaErrorIfApplicable(res, err)) return
    console.error('Error joining organization:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 4. Mengeluarkan anggota dari organisasi (Akses: Head)
export async function removeOrganizationMember(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  const { memberProfileId } = req.params

  if (!orgMemberContext || (orgMemberContext.role !== 'head' && orgMemberContext.role !== 'vice_head')) {
    return res.status(403).json({ error: 'Akses ditolak: Hanya Ketua atau Wakil Ketua yang dapat mengeluarkan anggota' })
  }

  if (orgMemberContext.profileId === memberProfileId) {
    return res.status(400).json({ error: 'Tidak dapat mengeluarkan diri sendiri.' })
  }

  try {
    // Pastikan member yang mau di-kick itu benar ada dan bukan owner
    const memberToKick = await prisma.organization_members.findUnique({
      where: {
        organization_id_profile_id: {
          organization_id: orgMemberContext.organizationId,
          profile_id: memberProfileId
        }
      }
    })

    if (!memberToKick) {
      return res.status(404).json({ error: 'Anggota tidak ditemukan di organisasi ini' })
    }

    if (memberToKick.role === 'head') {
      return res.status(400).json({ error: 'Tidak dapat mengeluarkan anggota dengan role Ketua' })
    }

    if (orgMemberContext.role === 'vice_head' && memberToKick.role === 'vice_head') {
      return res.status(403).json({ error: 'Akses ditolak: Wakil Ketua tidak dapat mengeluarkan sesama Wakil Ketua' })
    }

    // Hapus dari organization_members
    await prisma.organization_members.delete({
      where: {
        organization_id_profile_id: {
          organization_id: orgMemberContext.organizationId,
          profile_id: memberProfileId
        }
      }
    })

    return res.status(200).json({ success: true, message: 'Anggota berhasil dikeluarkan' })
  } catch (err) {
    console.error('Error removing member:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// ==========================================
// KELUARGA ORGANISASI & TAUTAN CABANG (FAM LINK)
// ==========================================

// 1. Ambil Informasi Keluarga & Status Cabang
export async function getFamilyInfo(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  const user = (req as any).user
  if (!orgMemberContext) {
    return res.status(403).json({ error: 'Akses ditolak' })
  }

  try {
    const org = await prisma.organizations.findUnique({
      where: { id: orgMemberContext.organizationId },
      include: {
        parent: {
          select: {
            id: true,
            name: true,
            slug: true,
            logo_url: true,
            owner_id: true
          }
        },
        children: {
          select: {
            id: true,
            name: true,
            slug: true,
            logo_url: true,
            created_at: true,
            _count: {
              select: { organization_members: true }
            }
          },
          orderBy: { name: 'asc' }
        }
      }
    })

    if (!org) {
      return res.status(404).json({ error: 'Organisasi tidak ditemukan' })
    }

    const isParent = org.children.length > 0 || (Boolean(org.family_code) && !org.parent_id)
    const isBranch = Boolean(org.parent_id)
    const roleInFamily = isBranch ? 'branch' : (isParent ? 'parent' : 'independent')

    // Di skema Freemium, Fam Link terbuka gratis (3 cabang dasar + ekstra add-on)
    const quotaTargetOrgId = isBranch && org.parent_id ? org.parent_id : org.id
    const quotaSummary = await getWorkspaceQuotaSummary(quotaTargetOrgId)

    // Hanya Head, Wakil Ketua, dan Sekretaris yang dapat melihat family_code
    const canManage = orgMemberContext.role === 'head' || orgMemberContext.role === 'vice_head' || orgMemberContext.role === 'sekretaris'
    const familyCode = canManage ? org.family_code : null

    return res.status(200).json({
      is_family: roleInFamily !== 'independent',
      role_in_family: roleInFamily,
      family_code: familyCode,
      parent: org.parent ? {
        id: org.parent.id,
        name: org.parent.name,
        slug: org.parent.slug,
        logo_url: org.parent.logo_url
      } : null,
      children: org.children.map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        logo_url: c.logo_url,
        created_at: c.created_at,
        members_count: c._count.organization_members
      })),
      covered_by_family: isBranch,
      has_family_subscription: true,
      fam_link_quota: quotaSummary.famLinks
    })
  } catch (err) {
    console.error('Error getting family info:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 2. Generate / Perbarui Kode Tautan Keluarga (Head & Wakil Ketua Induk)
export async function generateFamilyCode(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  const user = (req as any).user
  if (!orgMemberContext || (orgMemberContext.role !== 'head' && orgMemberContext.role !== 'vice_head')) {
    return res.status(403).json({ error: 'Hanya Ketua atau Wakil Ketua yang dapat mengelola Kode Keluarga.' })
  }

  try {
    const org = await prisma.organizations.findUnique({
      where: { id: orgMemberContext.organizationId }
    })

    if (!org) {
      return res.status(404).json({ error: 'Organisasi tidak ditemukan' })
    }

    if (org.parent_id) {
      return res.status(400).json({ error: 'Organisasi yang sudah menjadi cabang tidak dapat menjadi induk.' })
    }

    // Di skema Freemium, setiap workspace bebas membuat Kode Fam Link (hingga 3 cabang gratis + ekstra add-on)

    // Generate kode unik dan mudah dibaca: misal MUSIK-FAM-8492
    const prefix = org.slug.replace(/[^a-zA-Z0-9]/g, '').substring(0, 4).toUpperCase() || 'HUB'
    const randomDigits = Math.floor(1000 + Math.random() * 9000)
    const newCode = `${prefix}-FAM-${randomDigits}`

    const updated = await prisma.organizations.update({
      where: { id: org.id },
      data: { family_code: newCode }
    })

    return res.status(200).json({
      success: true,
      family_code: updated.family_code,
      message: 'Kode tautan keluarga berhasil dibuat.'
    })
  } catch (err) {
    console.error('Error generating family code:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 3. Tautkan Cabang ke Induk via Kode Keluarga (Head & Wakil Ketua Cabang)
export async function linkBranchToFamily(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  const user = (req as any).user
  if (!orgMemberContext || (orgMemberContext.role !== 'head' && orgMemberContext.role !== 'vice_head')) {
    return res.status(403).json({ error: 'Hanya Ketua atau Wakil Ketua organisasi yang dapat menautkan ke Induk.' })
  }

  const { familyCode } = req.body
  if (!familyCode || typeof familyCode !== 'string' || familyCode.trim() === '') {
    return res.status(400).json({ error: 'Kode Tautan Keluarga wajib diisi.' })
  }

  const cleanCode = familyCode.trim().toUpperCase()

  try {
    const currentOrg = await prisma.organizations.findUnique({
      where: { id: orgMemberContext.organizationId },
      include: {
        children: { select: { id: true } }
      }
    })

    if (!currentOrg) {
      return res.status(404).json({ error: 'Organisasi Anda tidak ditemukan.' })
    }

    if (currentOrg.parent_id) {
      return res.status(400).json({ error: 'Organisasi ini sudah terhubung ke induk lain. Putuskan tautan terlebih dahulu.' })
    }

    if (currentOrg.children.length > 0) {
      return res.status(400).json({ error: 'Organisasi yang sudah memiliki cabang tidak dapat ditautkan sebagai cabang ke induk lain.' })
    }

    // Temukan Induk berdasarkan family_code
    const parentOrg = await prisma.organizations.findUnique({
      where: { family_code: cleanCode }
    })

    if (!parentOrg) {
      return res.status(404).json({ error: 'Kode Tautan Keluarga tidak valid atau tidak ditemukan.' })
    }

    if (parentOrg.id === currentOrg.id) {
      return res.status(400).json({ error: 'Tidak dapat menautkan organisasi ke dirinya sendiri.' })
    }

    if (parentOrg.parent_id) {
      return res.status(400).json({ error: 'Organisasi yang berstatus cabang tidak dapat menjadi induk untuk cabang lain.' })
    }

    // Tautkan cabang secara atomik dengan pengecekan hard limit Fam Link milik organisasi induk (3 + extra)
    await prisma.$transaction(async (tx) => {
      await assertFamLinkQuota(tx, parentOrg.id, user?.email)
      await tx.organizations.update({
        where: { id: currentOrg.id },
        data: { parent_id: parentOrg.id }
      })
    })

    clearSubCache(currentOrg.id)

    return res.status(200).json({
      success: true,
      message: `Berhasil menautkan ke ${parentOrg.name}. Seluruh data anggota, kas, dan riwayat absen Anda tetap aman.`,
      parent: {
        id: parentOrg.id,
        name: parentOrg.name,
        slug: parentOrg.slug
      }
    })
  } catch (err) {
    if (sendQuotaErrorIfApplicable(res, err)) return
    console.error('Error linking branch to family:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 3B. Tautkan Cabang Secara Langsung oleh Induk (Head / Wakil Ketua Induk)
export async function addBranchToFamily(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  const user = (req as any).user
  if (!orgMemberContext || (orgMemberContext.role !== 'head' && orgMemberContext.role !== 'vice_head')) {
    return res.status(403).json({ error: 'Hanya Ketua atau Wakil Ketua Induk yang dapat menambahkan cabang.' })
  }

  const { branchSlugOrId } = req.body || {}
  if (!branchSlugOrId || typeof branchSlugOrId !== 'string' || branchSlugOrId.trim() === '') {
    return res.status(400).json({ error: 'ID atau Slug organisasi cabang wajib diisi.' })
  }

  try {
    const parentOrg = await prisma.organizations.findUnique({
      where: { id: orgMemberContext.organizationId }
    })

    if (!parentOrg) {
      return res.status(404).json({ error: 'Organisasi Induk tidak ditemukan.' })
    }

    if (parentOrg.parent_id) {
      return res.status(400).json({ error: 'Organisasi cabang tidak dapat menambahkan cabang lain.' })
    }

    const cleanParam = branchSlugOrId.trim()
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanParam)

    const targetBranch = await prisma.organizations.findFirst({
      where: isUuid ? { id: cleanParam } : { slug: cleanParam.toLowerCase() },
      include: { _count: { select: { children: true } } }
    })

    if (!targetBranch) {
      return res.status(404).json({ error: 'Organisasi cabang tidak ditemukan.' })
    }

    if (targetBranch.id === parentOrg.id) {
      return res.status(400).json({ error: 'Tidak dapat menautkan organisasi ke dirinya sendiri.' })
    }

    if (targetBranch._count.children > 0) {
      return res.status(400).json({ error: `${targetBranch.name} sudah memiliki cabang sendiri sehingga tidak dapat dijadikan cabang.` })
    }

    if (targetBranch.parent_id === parentOrg.id) {
      return res.status(400).json({ error: `${targetBranch.name} sudah menjadi cabang dari organisasi ini.` })
    }

    if (targetBranch.parent_id) {
      return res.status(400).json({ error: `${targetBranch.name} sudah terhubung ke organisasi induk lain.` })
    }

    // Update parent_id secara atomik dengan pengecekan hard limit Fam Link induk
    await prisma.$transaction(async (tx) => {
      await assertFamLinkQuota(tx, parentOrg.id, user?.email)
      await tx.organizations.update({
        where: { id: targetBranch.id },
        data: { parent_id: parentOrg.id }
      })
    })

    clearSubCache(targetBranch.id)

    return res.status(200).json({
      success: true,
      message: `Berhasil menautkan ${targetBranch.name} sebagai cabang dari ${parentOrg.name}.`,
      branch: {
        id: targetBranch.id,
        name: targetBranch.name,
        slug: targetBranch.slug,
        logo_url: targetBranch.logo_url
      }
    })
  } catch (err) {
    if (sendQuotaErrorIfApplicable(res, err)) return
    console.error('Error adding branch to family:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 4. Putuskan Tautan Cabang (Head / Wakil Ketua Cabang melepaskan diri ATAU Head / Wakil Ketua Induk melepas Cabang)
export async function unlinkBranchFromFamily(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  if (!orgMemberContext || (orgMemberContext.role !== 'head' && orgMemberContext.role !== 'vice_head')) {
    return res.status(403).json({ error: 'Hanya Ketua atau Wakil Ketua yang dapat memutuskan tautan cabang.' })
  }

  const { branchOrgId } = req.body || {}

  try {
    const currentOrg = await prisma.organizations.findUnique({
      where: { id: orgMemberContext.organizationId }
    })

    if (!currentOrg) {
      return res.status(404).json({ error: 'Organisasi tidak ditemukan.' })
    }

    // Skenario A: Jika pemanggil adalah Cabang yang ingin keluar
    if (currentOrg.parent_id) {
      await prisma.organizations.update({
        where: { id: currentOrg.id },
        data: { parent_id: null }
      })
      clearSubCache(currentOrg.id)
      return res.status(200).json({
        success: true,
        message: 'Berhasil memutuskan hubungan dari Organisasi Induk. Organisasi Anda kini kembali mandiri.'
      })
    }

    // Skenario B: Jika pemanggil adalah Induk yang ingin melepas salah satu Cabangnya
    if (branchOrgId) {
      const branchToUnlink = await prisma.organizations.findFirst({
        where: { id: branchOrgId, parent_id: currentOrg.id }
      })

      if (!branchToUnlink) {
        return res.status(404).json({ error: 'Cabang tidak ditemukan di bawah organisasi ini.' })
      }

      await prisma.organizations.update({
        where: { id: branchOrgId },
        data: { parent_id: null }
      })
      clearSubCache(branchOrgId)

      return res.status(200).json({
        success: true,
        message: `Cabang ${branchToUnlink.name} berhasil dilepas dari keluarga organisasi.`
      })
    }

    return res.status(400).json({ error: 'Organisasi ini bukan cabang dan ID cabang tidak disertakan.' })
  } catch (err) {
    console.error('Error unlinking branch:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 5. Daftar Seluruh Cabang dalam 1 Keluarga (Untuk Fast Switcher & Kolaborasi)
export async function getFamilyBranches(req: Request, res: Response) {
  const orgMemberContext = (req as any).orgMember
  if (!orgMemberContext) {
    return res.status(403).json({ error: 'Akses ditolak.' })
  }

  try {
    const currentOrg = await prisma.organizations.findUnique({
      where: { id: orgMemberContext.organizationId },
      select: {
        id: true,
        name: true,
        slug: true,
        logo_url: true,
        parent_id: true,
        parent: {
          select: {
            id: true,
            name: true,
            slug: true,
            logo_url: true,
            children: {
              select: {
                id: true,
                name: true,
                slug: true,
                logo_url: true
              },
              orderBy: { name: 'asc' }
            }
          }
        },
        children: {
          select: {
            id: true,
            name: true,
            slug: true,
            logo_url: true
          },
          orderBy: { name: 'asc' }
        }
      }
    })

    if (!currentOrg) {
      return res.status(404).json({ error: 'Organisasi tidak ditemukan' })
    }

    // Jika organisasi saat ini adalah Induk
    if (currentOrg.children.length > 0) {
      const branches = [
        {
          id: currentOrg.id,
          name: currentOrg.name,
          slug: currentOrg.slug,
          logo_url: currentOrg.logo_url,
          is_parent: true,
          is_current: true
        },
        ...currentOrg.children.map((c) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          logo_url: c.logo_url,
          is_parent: false,
          is_current: false
        }))
      ]
      return res.status(200).json({ is_family: true, branches })
    }

    // Jika organisasi saat ini adalah Cabang
    if (currentOrg.parent) {
      const parent = currentOrg.parent
      const branches = [
        {
          id: parent.id,
          name: parent.name,
          slug: parent.slug,
          logo_url: parent.logo_url,
          is_parent: true,
          is_current: false
        },
        ...parent.children.map((c) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          logo_url: c.logo_url,
          is_parent: false,
          is_current: c.id === currentOrg.id
        }))
      ]
      return res.status(200).json({ is_family: true, branches })
    }

    // Organisasi mandiri (bukan keluarga)
    return res.status(200).json({ is_family: false, branches: [] })
  } catch (err) {
    console.error('Error getting family branches:', err)
    return res.status(500).json({ error: 'Internal Server Error' })
  }
}

// 26. Consolidated Dashboard Overview Endpoint (Memuat seluruh ringkasan dalam 1 query batch)
export async function getOrgDashboardOverview(req: any, res: Response) {
  const orgMemberContext = req.orgMember;
  const userId = req.user?.id;

  if (!orgMemberContext) {
    return res.status(403).json({ error: 'Akses organisasi dibatasi' });
  }

  const orgId = orgMemberContext.organizationId;

  try {
    const now = new Date();

    const [
      org,
      currentMember,
      membersCount,
      goals,
      incomeSum,
      expenseSum,
      recentRecords,
      userKasRecords,
      agendas,
      periodRecords
    ] = await Promise.all([
      // 1. Org info & settings
      prisma.organizations.findUnique({
        where: { id: orgId },
        select: {
          id: true,
          name: true,
          slug: true,
          logo_url: true,
          dues_target_amount: true,
          dues_presets: true,
          is_edu: true,
          owner_id: true,
          parent_id: true,
          parent: {
            select: {
              id: true,
              name: true,
              slug: true,
              owner_id: true
            }
          },
          _count: {
            select: {
              school_links_as_school: true
            }
          }
        }
      }),

      // 2. Current member profile & role
      prisma.organization_members.findUnique({
        where: {
          organization_id_profile_id: {
            organization_id: orgId,
            profile_id: userId
          }
        },
        select: {
          role: true,
          joined_at: true,
          custom_data: true
        }
      }),

      // 3. Member count (excluding auditor)
      prisma.organization_members.count({
        where: {
          organization_id: orgId,
          role: { not: 'auditor' as any }
        }
      }),

      // 4. Goals (top active)
      prisma.goals.findMany({
        where: { organization_id: orgId },
        orderBy: { created_at: 'desc' },
        take: 10
      }),

      // 5. Total Income
      prisma.financial_records.aggregate({
        where: { organization_id: orgId, type: 'income' },
        _sum: { amount: true }
      }),

      // 6. Total Expense
      prisma.financial_records.aggregate({
        where: { organization_id: orgId, type: 'expense' },
        _sum: { amount: true }
      }),

      // 7. Recent Financial Records (only 10 rows)
      prisma.financial_records.findMany({
        where: { organization_id: orgId },
        orderBy: [
          { transaction_date: 'desc' },
          { created_at: 'desc' }
        ],
        take: 10,
        include: {
          profile: {
            select: {
              full_name: true,
              email: true
            }
          }
        }
      }),

      // 8. User Kas records for quick debt/tunggakan calculation
      prisma.financial_records.findMany({
        where: {
          organization_id: orgId,
          profile_id: userId,
          category: 'Uang Kas'
        },
        select: { amount: true }
      }),

      // 9. Ongoing or upcoming active sessions
      prisma.attendance_sessions.findMany({
        where: {
          is_active: true,
          OR: [
            { organization_id: orgId },
            { shared_with_orgs: { has: orgId } }
          ],
          AND: [
            {
              OR: [
                { start_time: { gte: now } },
                { end_time: { gte: now } }
              ]
            }
          ]
        },
        orderBy: { start_time: 'asc' },
        take: 5
      }),

      // 10. Dues Period Settings
      prisma.$queryRawUnsafe<any[]>(
        `SELECT dues_start_period, dues_end_period FROM public.organizations WHERE id = $1::uuid`,
        orgId
      ).catch(() => [])
    ]);

    const income = incomeSum._sum.amount ? Number(incomeSum._sum.amount) : 0;
    const expense = expenseSum._sum.amount ? Number(expenseSum._sum.amount) : 0;
    const balance = income - expense;

    // Attach dues period settings to org object
    const periodSettings = (periodRecords && periodRecords[0]) ? periodRecords[0] : {};
    const duesStartPeriod = periodSettings.dues_start_period || null;
    const duesEndPeriod = periodSettings.dues_end_period || null;
    if (org) {
      (org as any).dues_start_period = duesStartPeriod;
      (org as any).dues_end_period = duesEndPeriod;
    }

    // Hitung tunggakan kas jika ada target iuran
    const targetAmt = org?.dues_target_amount ? Number(org.dues_target_amount) : 0;
    let myTunggakan = 0;
    if (targetAmt > 0 && currentMember?.role !== 'auditor') {
      let months = 0;
      if (duesStartPeriod) {
        // Mode Periode Kas (misal: 2025-01 s.d. 2025-06)
        const [sYear, sMonth] = duesStartPeriod.split('-').map(Number);
        if (now.getFullYear() < sYear || (now.getFullYear() === sYear && (now.getMonth() + 1) < sMonth)) {
          months = 0;
        } else {
          let eYear = now.getFullYear();
          let eMonth = now.getMonth() + 1;
          if (duesEndPeriod) {
            const [endY, endM] = duesEndPeriod.split('-').map(Number);
            // Batasi jika sekarang sudah melewati akhir periode
            if (now.getFullYear() > endY || (now.getFullYear() === endY && (now.getMonth() + 1) >= endM)) {
              eYear = endY;
              eMonth = endM;
            }
          }
          months = (eYear - sYear) * 12 + (eMonth - sMonth) + 1;
          if (months < 1) months = 0;
        }
      } else if (currentMember?.joined_at) {
        const joined = new Date(currentMember.joined_at);
        months = (now.getFullYear() - joined.getFullYear()) * 12 + (now.getMonth() - joined.getMonth()) + 1;
        if (months < 1) months = 1;
      }
      const expected = months * targetAmt;
      const paid = userKasRecords.reduce((acc, curr) => acc + Number(curr.amount), 0);
      myTunggakan = Math.max(0, expected - paid);
    }

    // Role fallback jika developer god-mode
    const isAdminUser = isSuperAdminEmail(req.user?.email);
    const detectedRole = (isAdminUser || (org && org.owner_id === userId))
      ? 'head'
      : (currentMember?.role || orgMemberContext.role || 'member');

    // Model Freemium + Add-ons: fitur inti selalu aktif, sertakan ringkasan kuota workspace
    let quota: any = null;
    if (org?.id) {
      try {
        quota = await getWorkspaceQuotaSummary(org.id);
      } catch (qErr) {
        console.error('Failed to load quota summary for overview:', qErr);
      }
    }

    return res.status(200).json({
      org,
      role: detectedRole,
      memberInfo: currentMember,
      membersCount,
      goals: goals || [],
      financialSummary: { income, expense, balance },
      records: recentRecords || [],
      myTunggakan,
      agendas: agendas || [],
      trialInfo: null,
      quota
    });
  } catch (err: any) {
    console.error('Error fetching org overview:', err);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}


