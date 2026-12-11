import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.assetterminal.app",
  appName: "全资产终端",
  webDir: "out",
  backgroundColor: "#000000",
  android: {
    allowMixedContent: true,
    backgroundColor: "#000000",
  },
  plugins: {
    CapacitorHttp: {
      enabled: false,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#000000",
      overlaysWebView: false,
    },
  },
};

export default config;
