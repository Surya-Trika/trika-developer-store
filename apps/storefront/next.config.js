//@ts-check

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Workspace packages ship TypeScript source, so Next.js compiles them.
  transpilePackages: [
    '@trika/commerce-sdk',
    '@trika/page-schema',
    '@trika/components',
    '@trika/templates',
    '@trika/adapter-mock',
    '@trika/adapter-kibo',
    '@trika/adapter-vtex',
  ],
};

module.exports = nextConfig;
