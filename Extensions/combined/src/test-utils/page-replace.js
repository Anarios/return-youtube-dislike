// jsdom makes location.replace read-only, so the spy sits on the object behind it.
function spyOnPageReplace() {
  const [implementation] = Object.getOwnPropertySymbols(window.location);
  return jest.spyOn(window.location[implementation], "replace").mockImplementation(() => {});
}

module.exports = { spyOnPageReplace };
