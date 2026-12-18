// Orbit-Symbole: einheitliche Strich-Symbole auf farbigem Verlauf (statt Emojis).
// orbitIcon('📅') oder orbitIcon('calendar') -> <span class="oi oi-calendar"><svg …></span>
(() => {
  const P = {
    screen: '<rect x="2.5" y="3.5" width="19" height="13" rx="2.5"/><path d="M8 20.5h8M12 16.5v4"/><path d="M10.2 7.6v4.8l4.2-2.4z" fill="currentColor"/>',
    translate: '<path d="M3 5.5h9M7.5 3v2.5M5 5.5c.6 3.6 3 6.4 6.5 7.6M10.5 5.5C9.8 9.4 7.4 12 3.8 13.3"/><path d="M13.5 21l3.8-9.5 3.8 9.5M14.9 17.6h4.8"/>',
    bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6.5 2.5 8.5 2.5 8.5h-17S6 15.5 6 9z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/><path d="M20.5 3.5l1.2-1.2M2.3 2.3l1.2 1.2" opacity=".8"/>',
    folder: '<path d="M3 7.5a2 2 0 0 1 2-2h4l2 2.2h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 16.5v-5.5M9.6 13.3 12 11l2.4 2.3"/>',
    clipboard: '<rect x="8.5" y="2.5" width="7" height="4" rx="1.2"/><path d="M15.5 4.5h2a2 2 0 0 1 2 2V19a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h4"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/><path d="M9 15.3l2 2 4-4"/>',
    settings: '<path d="M4 6.5h9M17 6.5h3M4 12h3M11 12h9M4 17.5h11M19 17.5h1"/><circle cx="15" cy="6.5" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17.5" r="2"/>',
    friend: '<circle cx="9.5" cy="8" r="3.8"/><path d="M2.5 20.5v-.8a7 7 0 0 1 14 0v.8"/><path d="M19.5 7.5v6M16.5 10.5h6"/>',
    party: '<path d="M12 2.8l2.6 5.5 6 .8-4.4 4.1 1.2 6L12 16.3l-5.4 2.9 1.2-6-4.4-4.1 6-.8z"/>',
    keyboard: '<rect x="2" y="6" width="20" height="12" rx="2.5"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    orbit: '<circle cx="12" cy="12" r="3.2" fill="currentColor"/><ellipse cx="12" cy="12" rx="10" ry="4.3" transform="rotate(-28 12 12)"/>',
    games: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8" cy="8" r="1.3" fill="currentColor"/><circle cx="16" cy="8" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="8" cy="16" r="1.3" fill="currentColor"/><circle cx="16" cy="16" r="1.3" fill="currentColor"/>',
    watch: '<path d="M3 10h18v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3.2 10 2.6 6.4a1.5 1.5 0 0 1 1.2-1.7l13.6-2.4a1.5 1.5 0 0 1 1.7 1.2l.5 2.8z"/><path d="M7.5 5.6l2.2 3M12.5 4.7l2.2 3"/><path d="M10.5 13.2v5l4-2.5z" fill="currentColor"/>',
    pccheck: '<rect x="2.5" y="3.5" width="19" height="13" rx="2.5"/><path d="M8 20.5h8M12 16.5v4"/><path d="M5.5 10.5h3l1.6-3.2 2.6 6 1.6-2.8h4.2"/>',
    camera: '<path d="M3 8.5a2 2 0 0 1 2-2h2.2l1.6-2.2h6.4l1.6 2.2H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.6"/>',
    gallery: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="9.5" r="1.8"/><path d="M3.5 17.5l5-5 4 4 2.5-2.5 5.5 5.5"/>',
    pin: '<path d="M14.5 3.5l6 6-3 1-3.5 3.5.5 4-2 2-4-4-4.5 4.5M9.5 14.5l-4-4 2-2 4 .5L15 5.5z"/>',
    timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5M12 2.5V6M19 6.5l1.5-1.5"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/><path d="M8.5 21h7"/>',
    cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h2.7l2.4 11.2a1.6 1.6 0 0 0 1.6 1.3h8.4a1.6 1.6 0 0 0 1.6-1.2l1.6-6.8H6.2"/>',
    send: '<path d="M21 3 10.5 13.5"/><path d="M21 3l-6.5 18-4-7.5-7.5-4z"/>',
    repeat: '<path d="M17 2.5l3 3-3 3"/><path d="M4 11.5v-1a5 5 0 0 1 5-5h11M7 21.5l-3-3 3-3"/><path d="M20 12.5v1a5 5 0 0 1-5 5H4"/>'
  };
  const FROM_EMOJI = {
    '📺': 'screen', '🖥️': 'screen', '🌐': 'translate', '🔔': 'bell', '📁': 'folder', '📋': 'clipboard', '📅': 'calendar',
    '⚙️': 'settings', '👋': 'friend', '🎉': 'party', '⌨️': 'keyboard', '🪐': 'orbit', '🧩': 'orbit', '🔁': 'repeat', '🎲': 'games', '🍿': 'watch', '🩺': 'pccheck', '📸': 'camera', '🖼️': 'gallery', '🖼': 'gallery', '📌': 'pin', '⏱️': 'timer', '⏱': 'timer', '📤': 'send', '🛒': 'cart', '🎙️': 'mic', '🎙': 'mic'
  };
  window.orbitIcon = function (icon, size) {
    const name = P[icon] ? icon : FROM_EMOJI[icon] || FROM_EMOJI[String(icon || '').replace(/️/g, '') + '️'];
    const span = document.createElement('span');
    span.className = `oi oi-${name || 'other'}`;
    if (size) span.classList.add(`oi-${size}`);
    if (name) {
      span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${P[name]}</svg>`;
    } else {
      span.textContent = icon || '';
    }
    return span;
  };
})();
