import type { ReactNode } from "react";
import { Header } from "@/components/header";
import "./docs.css";

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="paper">
      <Header />
      {children}
    </div>
  );
}
