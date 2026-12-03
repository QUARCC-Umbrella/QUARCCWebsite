// Site-wide constants: canonical origin, contact channels, navigation, and the
// Organization / WebSite JSON-LD shared by every page.

export const SITE_URL = "https://www.quarcc.com";
export const SITE_NAME = "QUARCC";
export const SITE_FULL_NAME = "Quantitative Research and Competitions Club";
export const DEFAULT_DESCRIPTION =
  "QUARCC is a student-run quantitative finance club in Montreal: speaker series, workshops, a research group running live paper funds, and trading competitions.";
export const DEFAULT_IMAGE = "/quarcc-logo-512.png";

export const CONTACT = {
  email: "info@quarcc.com",
  researchEmail: "research.quarcc@gmail.com",
  instagram: "https://www.instagram.com/quarcc.mtl/",
  instagramHandle: "@quarcc.mtl",
  linkedin: "https://www.linkedin.com/company/quarcc/",
  linkedinHandle: "/company/quarcc",
  x: "https://x.com/quarccmtl",
  xHandle: "@quarccmtl",
  discord: "https://discord.gg/Zum75d7Ppp",
  discordHandle: "discord.gg/Zum75d7Ppp",
  github: "https://github.com/QUARCC-Umbrella",
};

// Sponsorship enquiries (the "Sponsor us" card and footer link) go to the research inbox.
export const PARTNER_EMAIL = "research.quarcc@gmail.com";
export const PARTNER_MAILTO = `mailto:${PARTNER_EMAIL}?subject=${encodeURIComponent("Sponsoring QUARCC")}`;

export const NAV = [
  { href: "/paper-fund/", label: "Live Strategies" },
  { href: "/research/", label: "Research" },
  { href: "/trophies/", label: "Trophies" },
  { href: "/events/", label: "Events" },
  { href: "/teams/", label: "Teams" },
  { href: "/about/", label: "About" },
  { href: "/sponsor/", label: "Sponsor" },
];

export const FOOTER_EXPLORE = [...NAV, { href: "/faq/", label: "FAQ" }];

// External community links (footer and the header's dropdown card).
export const COMMUNITY = [
  { href: CONTACT.discord, label: "Discord" },
  { href: CONTACT.linkedin, label: "LinkedIn" },
  { href: CONTACT.instagram, label: "Instagram" },
  { href: CONTACT.x, label: "X" },
  { href: CONTACT.github, label: "GitHub" },
];

export function absoluteUrl(path = "/") {
  return new URL(path, SITE_URL).toString();
}

// The host 301s "/about" to "/about/", so every internal page URL ends in a slash.
export function pageUrl(path: string) {
  if (/\.[a-z0-9]+$/i.test(path) || path.includes("#") || path.includes("?")) return path;
  return path.endsWith("/") ? path : `${path}/`;
}

export const ORG_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

export const organizationSchema = {
  "@type": "Organization",
  "@id": ORG_ID,
  name: SITE_NAME,
  alternateName: SITE_FULL_NAME,
  url: `${SITE_URL}/`,
  logo: {
    "@type": "ImageObject",
    url: absoluteUrl(DEFAULT_IMAGE),
    width: 512,
    height: 512,
  },
  email: CONTACT.email,
  description: DEFAULT_DESCRIPTION,
  foundingLocation: { "@type": "Place", name: "Montreal, Quebec, Canada" },
  address: {
    "@type": "PostalAddress",
    addressLocality: "Montreal",
    addressRegion: "QC",
    addressCountry: "CA",
  },
  parentOrganization: { "@type": "CollegeOrUniversity", name: "Concordia University" },
  sameAs: [CONTACT.instagram, CONTACT.linkedin, CONTACT.x, CONTACT.github],
};

export const websiteSchema = {
  "@type": "WebSite",
  "@id": WEBSITE_ID,
  url: `${SITE_URL}/`,
  name: SITE_NAME,
  alternateName: SITE_FULL_NAME,
  publisher: { "@id": ORG_ID },
  inLanguage: "en-CA",
};

export function breadcrumbSchema(items: { name: string; path: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

// File-name form of a person's name: "Félix Aubry DeFilippo" -> "felix-aubry-defilippo".
export function nameSlug(name: string) {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function initials(name: string) {
  const parts = name
    .replace(/[^\p{L}\s-]/gu, "")
    .split(/[\s-]+/)
    .filter(Boolean);
  if (!parts.length) return "";
  // First letters of the first two name parts: "Anne-Marie Smith" -> "AM".
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}
