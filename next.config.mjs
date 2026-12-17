/** @type {import('next').NextConfig} */
const capacitorBuild = process.env.CAPACITOR_BUILD === "true"

const nextConfig = {
  ...(capacitorBuild
    ? { output: "export" }
    : {
        async headers() {
          return [{
            source: "/:path*",
            headers: [
              { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
              { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
              { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
              { key: "X-Content-Type-Options", value: "nosniff" },
              { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
              { key: "Strict-Transport-Security", value: "max-age=63072000" },
              { key: "X-Frame-Options", value: "SAMEORIGIN" },
              { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
            ],
          }]
        },
      }),
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  ...(capacitorBuild ? { distDir: ".next-capacitor" } : {}),
}

export default nextConfig
