import type { Metadata } from "next";
import { Nunito, Outfit } from "next/font/google";
import {
  BRAND_DESCRIPTION,
  BRAND_DOMAIN,
  BRAND_KEYWORDS,
  BRAND_NAME,
  BRAND_OWNER,
  BRAND_TAGLINE,
} from "@/lib/brand";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const nunito = Nunito({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

const googleVerification = process.env.GOOGLE_SITE_VERIFICATION || "";

export const metadata: Metadata = {
  title: {
    default: BRAND_NAME,
    template: `%s · ${BRAND_NAME}`,
  },
  description: BRAND_DESCRIPTION,
  keywords: BRAND_KEYWORDS,
  metadataBase: new URL(BRAND_DOMAIN),
  applicationName: BRAND_NAME,
  authors: [{ name: BRAND_NAME, url: BRAND_DOMAIN }],
  creator: BRAND_NAME,
  publisher: BRAND_NAME,
  category: "education",
  openGraph: {
    type: "website",
    url: BRAND_DOMAIN,
    title: BRAND_NAME,
    description: `${BRAND_NAME}. ${BRAND_TAGLINE}`,
    siteName: BRAND_NAME,
    locale: "en_US",
    images: [
      {
        url: "/og-preview.jpg",
        width: 1024,
        height: 576,
        alt: `${BRAND_NAME}. ${BRAND_TAGLINE}`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: BRAND_NAME,
    description: `${BRAND_NAME}. ${BRAND_TAGLINE}`,
    images: ["/og-preview.jpg"],
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/brand/hassaan-funlab-logo.jpg", type: "image/jpeg" },
    ],
    apple: [{ url: "/brand/hassaan-funlab-logo.jpg" }],
  },
  verification: googleVerification ? { google: googleVerification } : undefined,
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      name: BRAND_NAME,
      alternateName: BRAND_KEYWORDS,
      url: BRAND_DOMAIN,
      description: BRAND_DESCRIPTION,
      inLanguage: "en",
      publisher: {
        "@type": "Organization",
        name: BRAND_NAME,
        url: BRAND_DOMAIN,
      },
    },
    {
      "@type": "Organization",
      name: BRAND_NAME,
      url: BRAND_DOMAIN,
      logo: `${BRAND_DOMAIN}/brand/hassaan-funlab-logo.jpg`,
      slogan: BRAND_TAGLINE,
    },
    {
      "@type": "Person",
      name: BRAND_OWNER,
      alternateName: ["Hassaan FunLab", "Hassan FunLab"],
      url: BRAND_DOMAIN,
      description: BRAND_DESCRIPTION,
    },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className={`${outfit.variable} ${nunito.variable}`}>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        {children}
      </body>
    </html>
  );
}
