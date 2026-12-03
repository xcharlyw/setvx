module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      // jsxImportSource: nativewind is what lets `className` exist on RN
      // components at all — without it every className is silently dropped.
      ["babel-preset-expo", { jsxImportSource: "nativewind" }],
      "nativewind/babel",
    ],
    // react-native-worklets/plugin must stay LAST (Reanimated 4 requirement).
    plugins: ["react-native-worklets/plugin"],
  };
};
