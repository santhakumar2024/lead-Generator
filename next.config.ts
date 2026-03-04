import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Required for using a custom server (disables built-in server optimizations)
  // that conflict with our node-cron custom server
  serverExternalPackages: ['nodemailer', 'googleapis', 'csv-parse', 'csv-stringify', 'node-cron'],
};

export default nextConfig;
