// Freund-Auswahl für Modul-Fenster: friendPicker(container, onChange) -> { get selected() }
window.friendPicker = async function (box, onChange, { multi = false } = {}) {
  const selected = new Map();
  const list = await window.orbit.friends();
  box.replaceChildren();
  if (!list.length) {
    const d = document.createElement('div');
    d.className = 'muted';
    d.textContent = 'Du hast noch keine Freunde in Orbit.';
    box.append(d);
  }
  list.sort((a, b) => Number(b.online) - Number(a.online));
  for (const f of list) {
    const chip = document.createElement('div');
    chip.className = `friend ${f.online ? '' : 'off'}`;
    chip.dataset.id = f.id;
    let pic;
    if (f.avatar) {
      pic = document.createElement('img');
      pic.src = f.avatar;
    } else {
      pic = document.createElement('span');
      pic.className = 'initial';
      pic.textContent = (f.name || '?').charAt(0).toUpperCase();
    }
    chip.append(pic, document.createTextNode(f.name + (f.online ? '' : ' (offline)')));
    chip.onclick = () => {
      if (!multi) {
        selected.clear();
        for (const c of box.children) c.classList.remove('sel');
      }
      if (selected.has(f.id)) {
        selected.delete(f.id);
        chip.classList.remove('sel');
      } else {
        selected.set(f.id, f);
        chip.classList.add('sel');
      }
      onChange && onChange([...selected.values()]);
    };
    box.append(chip);
  }
  // Nur ein Freund online -> gleich auswählen
  const online = list.filter((f) => f.online);
  const chips = [...box.querySelectorAll('.friend[data-id]')];
  if (online.length === 1) chips[list.indexOf(online[0])].click();
  if (multi) {
    const byId = new Map(chips.map((c) => [c.dataset.id, c]));
    const refresh = await window.orbitGroupChips(box, {
      friendIds: list.map((f) => f.id),
      isSelected: (id) => selected.has(id),
      setSelected: (id, on) => { const c = byId.get(id); if (c && selected.has(id) !== on) c.click(); }
    });
    for (const c of chips) c.addEventListener('click', refresh);
  }
  return { get selected() { return [...selected.values()]; } };
};

// Gruppen-Chips ("👥 Familie") vor die Freunde setzen: ein Klick wählt alle Mitglieder aus bzw. ab.
// Liefert eine Funktion, die den Zustand der Gruppen-Chips aktualisiert.
let groupCache = null;
window.orbitGroupChips = async function (box, { friendIds, isSelected, setSelected, onChange, locked = false }) {
  if (!groupCache) groupCache = window.orbit.groups ? window.orbit.groups().catch(() => []) : Promise.resolve([]);
  const known = new Set(friendIds);
  const groups = (await groupCache).map((g) => ({ ...g, members: g.members.filter((id) => known.has(id)) })).filter((g) => g.members.length);
  box.querySelectorAll('.friend.group').forEach((c) => c.remove());
  const made = groups.map((g) => {
    const chip = document.createElement('div');
    chip.className = 'friend group';
    chip.title = `${g.members.length} ${g.members.length === 1 ? 'Person' : 'Personen'}`;
    const ic = document.createElement('span');
    ic.className = 'initial';
    ic.textContent = '👥';
    chip.append(ic, document.createTextNode(g.name));
    chip.onclick = () => {
      if (locked) return;
      const all = g.members.every(isSelected);
      for (const id of g.members) setSelected(id, !all);
      refresh();
      onChange && onChange();
    };
    return [chip, g];
  });
  function refresh() { for (const [chip, g] of made) chip.classList.toggle('sel', g.members.every(isSelected)); }
  box.prepend(...made.map(([c]) => c));
  refresh();
  return refresh;
};
