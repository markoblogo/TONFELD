// Window rectangles and display work areas use logical pixels, including negative origins.
function fitToWorkArea(bounds, area) {
    const width = Math.min(bounds.width, area.width);
    const height = Math.min(bounds.height, area.height);
    return {
        x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)),
        y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height)),
        width, height
    };
}
module.exports = { fitToWorkArea };
