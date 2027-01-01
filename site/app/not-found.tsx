import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/header";
import "./docs/docs.css";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="paper">
      <Header />
      <main id="main" className="missing">
        <h1>Nobody works here</h1>
        <p className="lead">There is no page at this address. It may have moved.</p>
        <p>
          <Link className="button solid" href="/">
            Go to the start
          </Link>
          <Link className="button" href="/docs">
            Read the docs
          </Link>
        </p>
      </main>
    </div>
  );
}
