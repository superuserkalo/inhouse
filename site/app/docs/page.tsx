import type { Metadata } from "next";
import Link from "next/link";
import { allDocs } from "@/lib/docs";

const description = "How to deploy, use and change Inhouse.";

export const metadata: Metadata = { title: "Docs", description, alternates: { canonical: "/docs" } };

export default function DocsIndex() {
  return (
    <main id="main" className="docs-index">
      <h1>Docs</h1>
      <p className="lead">{description}</p>
      <ul>
        {allDocs().map((doc) => (
          <li key={doc.slug}>
            <Link href={`/docs/${doc.slug}`}>{doc.title}</Link>
            <p>{doc.description}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
