export default function manifest() {
  return {
    name: "每日记录",
    short_name: "每日记录",
    description: "个人使用的本地日常记录工具。",
    start_url: "/",
    display: "standalone",
    background_color: "#dfe8df",
    theme_color: "#dfe8df",
    lang: "zh-CN",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
