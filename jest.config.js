module.exports = {
  resetMocks: true,
  collectCoverage: false,
  transformIgnorePatterns: ["[/\\\\]node_modules[/\\\\](?!(echarts|zrender)[/\\\\](?!dist))"],
  transform: {
    "[/\\\\]node_modules[/\\\\](echarts|zrender)[/\\\\].+\\.js$": [
      "babel-jest",
      { babelrc: false, configFile: false, presets: [["@babel/preset-env", { targets: { node: "current" } }]] },
    ],
    "[/\\\\]Website[/\\\\].+\\.js$": ["babel-jest", { babelrc: false, presets: ["@babel/preset-env"] }],
    "\\.[jt]sx?$": "babel-jest",
  },
  modulePathIgnorePatterns: ["<rootDir>/.private/"],
  collectCoverageFrom: [
    "Extensions/common/**/*.js",
    "Extensions/combined/src/**/*.js",
    "Extensions/combined/*.js",
    "Extensions/UserScript/src/**/*.js",
  ],
  testPathIgnorePatterns: [
    "<rootDir>/.private/",
    "/node_modules/",
    "<rootDir>/Extensions/combined/dist/",
    "<rootDir>/test-results/",
    "<rootDir>/Extensions/combined/e2e/",
    "<rootDir>/Extensions/e2e/extension/",
    "<rootDir>/Extensions/UserScript/e2e/",
  ],
};
