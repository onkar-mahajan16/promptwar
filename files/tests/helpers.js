export const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(300).fill(7)]).toString("base64");
export const joint = { x: .5, y: .5 };
export const rawScene = () => ({
  scene: "window-lit room", summary: "Soft window light from the left.",
  light: { angle: 270, type: "window light", quality: "soft", tip: "Turn toward the window" },
  poses: [1, 2, 3].map(i => ({ name: "Pose " + i, tip: "Relax shoulders", ...Object.fromEntries(["head","neck","ls","rs","le","re","lw","rw","lh","rh","lk","rk","la","ra"].map(j => [j, { ...joint }])) })),
  recommendations: { settings: { exposure_ev: .7, iso: 400, white_balance_k: 5200, zoom: 1, filter: "Film" }, composition: ["Use thirds"], camera_tip: "Lower the camera" },
});
