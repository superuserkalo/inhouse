import Link from "next/link";
import { REPO } from "@/lib/site";

export function Header() {
  return (
    <header className="docs-top">
      <a className="skip button solid" href="#main">
        Skip to content
      </a>
      <Link className="wordmark" href="/">
        <span>inhouse</span>
        <small>
          Free and
          <br />
          open source
        </small>
      </Link>
      <nav aria-label="Main">
        <Link href="/docs">Docs</Link>
        <a className="button" href={REPO}>
          GitHub
        </a>
      </nav>
    </header>
  );
}
