// Three resting shots: hero, stream and After hours. Traverse the intervening animation in either direction.
window.LemrixStoryClock = function (fallLength, revealLength) {
  const tapeStart = fallLength + .24;
  const end = tapeStart + revealLength;
  const stops = [0, fallLength, end];
  let time = 0, destination = 0, requestedCover = 0, cover = 0, nightRest = 0;
  const toward = (value, target, distance) => value < target
    ? Math.min(target, value + distance) : Math.max(target, value - distance);
  return {
    get fall() { return Math.min(fallLength, time); },
    get reveal() { return Math.min(revealLength, Math.max(0, time - tapeStart)); },
    get cover() { return cover; },
    setGoal(index, footerFraction, immediate = false) {
      destination = stops[index];
      requestedCover = index === 2 ? Math.max(0, Math.min(1, footerFraction)) : 0;
      if (immediate) {
        time = destination;
        cover = requestedCover;
        nightRest = time === end ? .40 : 0;
      }
    },
    tick(deltaSeconds) {
      const dt = Math.min(Math.max(0, deltaSeconds), .085);
      const targetCover = time === end && nightRest >= .40 ? requestedCover : 0;
      cover = toward(cover, targetCover, dt * 2.65);
      if (cover > 0 && time === end && destination < end) return;
      const skippingAhead = destination === end && time < fallLength || requestedCover > 0;
      const rate = destination < time ? 1.85 : skippingAhead ? 2.04 : 1;
      time = toward(time, destination, dt * rate);
      nightRest = time === end ? nightRest + dt : 0;
    }
  };
};
