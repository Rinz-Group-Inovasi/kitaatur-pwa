import { MetadataRoute } from 'next'

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://kitatur.rinzgroup.web.id'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/personal/', '/org/', '/admin/', '/settings', '/app', '/payment/', '/upgrade'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
