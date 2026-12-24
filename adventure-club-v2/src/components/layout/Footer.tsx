import Link from "next/link";
import Image from "next/image";
import type { SocialLinks } from "@/types/homepage";
import styles from "./Footer.module.scss";

const links = [
  { name: "Home", href: "/" },
  { name: "Upcoming Treks", href: "/#treks" },
  { name: "Gallery", href: "/gallery" },
  { name: "Stories", href: "/#stories" },
];

export default function Footer({ socials }: { socials: SocialLinks }) {
  return (
    <footer className={styles.footer}>
      <div className={styles.container}>
        <div className={styles.top}>
          <div className={styles.brand}>
            <Image
              src="/logo/logo-bluegreen.png"
              alt="NAVIRA"
              width={48}
              height={27}
            />
            <div>
              <Image
                src="/logo/clubname-typography.png"
                alt="NAVIRA"
                width={119}
                height={20}
                className={styles.clubname}
              />
              <span>Srishti Manipal Institute</span>
            </div>
          </div>

          <ul className={styles.links}>
            {links.map((link) => (
              <li key={link.name}>
                <Link href={link.href}>{link.name}</Link>
              </li>
            ))}
          </ul>

          <div className={styles.socials}>
            {socials.instagram && (
              <a
                href={socials.instagram}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
              >
                Instagram
              </a>
            )}
            {socials.linkedin && (
              <a
                href={socials.linkedin}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="LinkedIn"
              >
                LinkedIn
              </a>
            )}
            {socials.email && (
              <a href={`mailto:${socials.email}`} aria-label="Email">
                Email
              </a>
            )}
            {socials.phone && (
              <a href={`tel:${socials.phone}`} aria-label="Phone">
                {socials.phone}
              </a>
            )}
          </div>
        </div>

        <div className={styles.bottom}>
          <p>© {new Date().getFullYear()} NAVIRA, Srishti Manipal Institute.</p>
          <p>Every summit begins with one step.</p>
        </div>

        <p className={styles.renameNote}>
          NAVIRA was formerly the SMI Adventure Club. Our email, Instagram and media links
          still use the old name.
        </p>
      </div>
    </footer>
  );
}
