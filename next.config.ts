import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["exceljs", "nodemailer", "imapflow", "mailparser"],
  poweredByHeader: false,
};

export default nextConfig;
