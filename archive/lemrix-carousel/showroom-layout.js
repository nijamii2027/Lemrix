// Keep carousel spacing in proportion to the visible photos, including short windows.
globalThis.LemrixShowroomLayout = (() => {
  function fit(width, height, naturalWidth, naturalHeight) {
    if (![width, height, naturalWidth, naturalHeight].every(n => Number.isFinite(n) && n > 0)) return null;
    const scale = Math.min(width / naturalWidth, height / naturalHeight);
    return { width: naturalWidth * scale, height: naturalHeight * scale };
  }
  function step(center, neighbours, galleryWidth, viewportWidth, mobile = false) {
    if (!center || galleryWidth <= 0 || viewportWidth <= 0) return null;
    const sideWidth = Math.max(0, ...neighbours.map(photo => {
      const angle = Math.abs(photo.tilt || 0) * Math.PI / 180;
      return (photo.width * Math.cos(angle) + photo.height * Math.sin(angle)) * photo.scale;
    }));
    const proportional = center.width / 2 + sideWidth / 2 + center.width * .28;
    // Retain the established wide-screen composition and the mobile edge previews.
    const available = mobile ? viewportWidth * .42 : Math.min(viewportWidth * .27, galleryWidth * .33);
    return Math.min(available, proportional);
  }
  function attach(gallery) {
    let frame = 0;
    function photo(slot) {
      const image = slot?.querySelector('img');
      if (!image?.naturalWidth) return null;
      return fit(slot.clientWidth, slot.clientHeight, image.naturalWidth, image.naturalHeight);
    }
    function layout() {
      frame = 0;
      if (!gallery.clientWidth || !gallery.clientHeight) return;
      const active = gallery.querySelector('.slot[data-pos="0"]:not([hidden])');
      const center = photo(active);
      if (!center) return;
      const neighbours = [...gallery.querySelectorAll('.slot[data-pos="-1"]:not([hidden]),.slot[data-pos="1"]:not([hidden])')].map(slot => {
        const size = photo(slot) || center;
        const style = getComputedStyle(slot);
        return { ...size, scale: parseFloat(style.getPropertyValue('--scale')) || .59, tilt: parseFloat(style.getPropertyValue('--tilt')) || 0 };
      });
      const distance = step(center, neighbours, gallery.clientWidth, window.innerWidth, window.matchMedia('(max-width:640px)').matches);
      if (distance !== null) gallery.style.setProperty('--step', distance.toFixed(2) + 'px');
    }
    function refresh() {
      if (!frame) frame = requestAnimationFrame(layout);
    }
    // Image load fires again when a legacy matte is removed for display.
    gallery.addEventListener('load', refresh, true);
    window.addEventListener('resize', refresh, { passive: true });
    if (typeof ResizeObserver === 'function') new ResizeObserver(refresh).observe(gallery);
    return { refresh };
  }
  return { fit, step, attach };
})();
