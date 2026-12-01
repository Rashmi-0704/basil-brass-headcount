import type { Metadata } from "next";
import "./live.css";

export const metadata: Metadata = {
  title: "Live email mode · Basil & Brass",
  description: "Run an event's RSVPs by real email: invitations, reminders, replies read by AI, and the Final headcount to the host.",
};

export default function LiveLayout({ children }: { children: React.ReactNode }) {
  return children;
}
