"use client";

import { env } from "./env";

// KakaoTalk sharing through the Kakao JavaScript SDK. It needs the app's JavaScript key
// (NEXT_PUBLIC_KAKAO_JS_KEY, a public key) and this site's domain registered in the Kakao
// developer console (플랫폼 → Web). Without either, the share sheet hides the KakaoTalk button.
const SDK = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js";

type KakaoSdk = {
  init: (key: string) => void;
  isInitialized: () => boolean;
  Share: { sendDefault: (o: unknown) => void };
};
declare global {
  interface Window {
    Kakao?: KakaoSdk;
  }
}

let loading: Promise<KakaoSdk> | null = null;

export const kakaoShareAvailable = () => !!env.kakaoJsKey;

function load(): Promise<KakaoSdk> {
  if (loading) return loading;
  loading = new Promise<KakaoSdk>((resolve, reject) => {
    if (window.Kakao) return resolve(window.Kakao);
    const s = document.createElement("script");
    s.src = SDK;
    s.async = true;
    s.crossOrigin = "anonymous";
    s.onload = () => (window.Kakao ? resolve(window.Kakao) : reject(new Error("kakao sdk")));
    s.onerror = () => {
      loading = null;
      reject(new Error("kakao sdk"));
    };
    document.head.appendChild(s);
  }).then((k) => {
    if (!k.isInitialized()) k.init(env.kakaoJsKey);
    return k;
  });
  return loading;
}

export type ShareContent = {
  title: string;
  description: string;
  url: string;
  button: string;
};

/** Opens KakaoTalk's friend/chat picker with a card that links back to the page. */
export async function shareToKakao(c: ShareContent) {
  const k = await load();
  const link = { mobileWebUrl: c.url, webUrl: c.url };
  k.Share.sendDefault({
    objectType: "feed",
    content: {
      title: c.title,
      description: c.description,
      imageUrl: `${window.location.origin}/icon-512.png`,
      imageWidth: 512,
      imageHeight: 512,
      link,
    },
    buttons: [{ title: c.button, link }],
  });
}
