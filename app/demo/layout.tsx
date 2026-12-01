import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Demo · Basil & Brass",
  description: "Sample guest lists, a reply editor, how the RSVP rules work, the file format and the developer API.",
};

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
