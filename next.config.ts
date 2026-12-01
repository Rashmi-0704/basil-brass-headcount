import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["exceljs", "nodemailer", "imapflow", "mailparser", "postgres"],
  poweredByHeader: false,
};

export default nextConfig;
