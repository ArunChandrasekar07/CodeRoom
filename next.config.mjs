/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async redirects() {
    return [
      { source: "/room", destination: "/#start", permanent: false },
      { source: "/room/", destination: "/#start", permanent: false },
      { source: "/replay", destination: "/dashboard", permanent: false },
      { source: "/join/:id", destination: "/room/:id", permanent: false },
      { source: "/rooms/:id", destination: "/room/:id", permanent: false },
      { source: "/interview/:id", destination: "/room/:id", permanent: false },
      { source: "/signin", destination: "/login", permanent: false },
      { source: "/sign-in", destination: "/login", permanent: false },
      { source: "/signup", destination: "/login", permanent: false },
      { source: "/sign-up", destination: "/login", permanent: false },
      { source: "/register", destination: "/login", permanent: false },
      { source: "/app", destination: "/dashboard", permanent: false },
      { source: "/interviews", destination: "/dashboard", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
