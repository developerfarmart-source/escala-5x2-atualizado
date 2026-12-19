const byId = id => document.getElementById(id);
const tabsKey = 'escala5x2-tabs';
function readScheduleTabs() {
  try {
    const saved = JSON.parse(localStorage.getItem(tabsKey));
    if (Array.isArray(saved?.tabs) && saved.tabs.length) return saved;
  } catch {}
  return {active:'principal',tabs:[{id:'principal',name:'Escala 1'}]};
}
const tabsState = readScheduleTabs();
const requestedTab = location.hash.match(/^#escala=([a-z0-9-]+)$/)?.[1];
const activeTab = tabsState.tabs.find(tab => tab.id === requestedTab)
  ?? tabsState.tabs.find(tab => tab.id === tabsState.active)
  ?? tabsState.tabs[0];
function tabStorageKey(key,id=activeTab.id) {
  return id === 'principal' ? key : key+':'+id;
}
const DAY = 86400000;
const standardCycle = 42;
const extendedCycle = 84;
let CYCLE = standardCycle;
const MONDAY = Date.UTC(2026, 11, 28);
const weekdays = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
const weekdayNames = ['Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado','Domingo'];
const defaultBusinessDay = {open:'07:00',close:'23:00'};
let defaultParameters;
try { defaultParameters = JSON.parse(localStorage.getItem(tabStorageKey('escala5x2-default-parameters'))); } catch {}
let businessHours = [];
try { businessHours = JSON.parse(localStorage.getItem(tabStorageKey('escala5x2-business-hours'))) ?? defaultParameters?.businessHours ?? []; } catch {}
const defaults = [...Array.from({length:5}, (_,i) => ({name:'Balconista '+(i+1), role:'Balconista'})), ...[1,2,3].map(i => ({name:'Caixa '+i,role:'Caixa',flexSunday:true}))];
const exceptionalShift = 'Turno excepcional';
const pharmacistRole = 'Farmacêutico(a)';
const shifts = ['1º turno','2º turno','Turno intermediário','Sem turno definido',exceptionalShift,pharmacistRole];
function currentShiftLabel(value) {
  return value?.replace(/horário quebrado/gi,shifts[2]);
}
const defaultShifts = [shifts[0],shifts[1],shifts[0],shifts[1],shifts[2],shifts[0],shifts[1],shifts[2]];
defaults.forEach((person,i) => person.shift = defaultShifts[i]);
for (const [i,shift] of shifts.slice(0,2).entries()) {
  for (let n=1;n<=3;n++) defaults.push({name:'WhatsApp '+(i*3+n),role:'WhatsApp',shift});
}
let stored;
try { stored = JSON.parse(localStorage.getItem(tabStorageKey('escala5x2-v1'))); } catch {}
let blockedOffDays = new Set(stored?.blockedOffDays ?? defaultParameters?.blockedOffDays ?? []);
function setupBlockedOffDays() {
  const container = byId('no-off-days');
  weekdays.slice(0,6).forEach((_,i) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = String(i);
    input.checked = blockedOffDays.has(i);
    label.append(input,weekdayNames[i]);
    container.append(label);
  });
}
function selectedBlockedDays() {
  return [...byId('no-off-days').querySelectorAll('input:checked')].map(input => Number(input.value));
}
function saveDefaultParameters() {
  const status = byId('default-parameters-status');
  const team = readTeam(byId('start').value,byId('end').value);
  if (!team.length || team.some(person => !person.name)) {
    status.textContent = 'Cadastre a equipe e preencha todos os nomes antes de salvar o padrão.';
    return;
  }
  if (team.some(person => !isTeamRole(person.role))) {
    status.textContent = 'Selecione uma função para cada funcionário antes de salvar o padrão.';
    return;
  }
  const standard = {
    mode:byId('mode').value,
    blockedOffDays:selectedBlockedDays(),
    businessHours,
    clerkRecommendations,
    shiftHoursVersion:2,
    cityCode:byId('schedule-city').value,
    shiftHours,
    team:team.map(({name,role,shift,exceptionalSaturday,exceptionalSunday,exceptionalHoliday,shiftPreference,blockedShifts,personalNoOffDays,fixedOffDays,noWhatsappSupport,flexSunday,flexThirdSunday,reliefRole,weekendsOff,holidaysOff}) => ({name,role,shift,exceptionalSaturday,exceptionalSunday,exceptionalHoliday,shiftPreference,blockedShifts,personalNoOffDays,fixedOffDays,noWhatsappSupport,flexSunday,flexThirdSunday,reliefRole,weekendsOff,holidaysOff}))
  };
  try {
    localStorage.setItem(tabStorageKey('escala5x2-default-parameters'),JSON.stringify(standard));
    saveTabDraft();
    status.textContent = 'Padrão salvo nesta aba. Novas abas abertas a partir dela começam com uma cópia.';
  } catch {
    status.textContent = 'Não foi possível salvar o padrão neste navegador.';
  }
}
function saveTabDraft() {
  const start = byId('start').value;
  const end = byId('end').value;
  blockedOffDays = new Set(selectedBlockedDays());
  return saveSettings({start,end,mode:byId('mode').value,people:readTeam(start,end)});
}
function setupScheduleTabs() {
  const list = byId('schedule-tab-list');
  const editor = byId('schedule-tab-editor');
  const input = byId('schedule-tab-name');
  const status = byId('schedule-tab-status');
  const dialog = byId('delete-schedule-dialog');
  let renaming;
  let deleting;
  let deleteButton;
  let activationTimer;
  let draggedTab;

  function persist() {
    try {
      localStorage.setItem(tabsKey,JSON.stringify(tabsState));
      return true;
    } catch {
      status.textContent = 'Não foi possível salvar as abas neste navegador.';
      return false;
    }
  }
  function navigate(tab) {
    history.replaceState(null,'','#escala='+tab.id);
    location.reload();
  }
  function switchTo(tab) {
    const old = tabsState.active;
    if (!saveTabDraft()) {
      status.textContent = 'Não foi possível salvar a escala atual antes de trocar de aba.';
      return false;
    }
    tabsState.active = tab.id;
    if (!persist()) {
      tabsState.active = old;
      return false;
    }
    navigate(tab);
    return true;
  }
  function moveTab(tab, destination, restoreFocus = false) {
    const previousTabs = tabsState.tabs;
    const source = previousTabs.indexOf(tab);
    if (source < 0 || destination < 0 || destination >= previousTabs.length || source === destination) return;
    const reordered = previousTabs.slice();
    reordered.splice(source, 1);
    reordered.splice(destination, 0, tab);
    tabsState.tabs = reordered;
    if (!persist()) {
      tabsState.tabs = previousTabs;
      return;
    }
    renderTabs();
    if (restoreFocus) list.children[destination].querySelector('.schedule-tab-name').focus();
    status.textContent = tab.name+' movida para a posição '+(destination+1)+'.';
  }
  function renderTabs() {
    list.replaceChildren(...tabsState.tabs.map(tab => {
      const item = document.createElement('div');
      const label = document.createElement('button');
      const close = document.createElement('button');
      item.className = 'schedule-tab';
      label.type = close.type = 'button';
      label.className = 'schedule-tab-name';
      label.textContent = tab.name;
      label.title = tab.name+' · Arraste ou use Alt + ←/→ para mover · Clique duas vezes para renomear';
      label.draggable = true;
      label.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight');
      label.ondragstart = event => {
        clearTimeout(activationTimer);
        draggedTab = tab;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain',tab.name);
      };
      label.ondragend = () => {
        draggedTab = undefined;
        list.querySelector('.is-drop-target')?.classList.remove('is-drop-target');
      };
      item.ondragover = event => {
        if (!draggedTab || draggedTab === tab) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        item.classList.add('is-drop-target');
      };
      item.ondragleave = event => {
        if (!item.contains(event.relatedTarget)) item.classList.remove('is-drop-target');
      };
      item.ondrop = event => {
        if (!draggedTab || draggedTab === tab) return;
        event.preventDefault();
        item.classList.remove('is-drop-target');
        moveTab(draggedTab,tabsState.tabs.indexOf(tab));
        draggedTab = undefined;
      };
      close.className = 'schedule-tab-close';
      close.textContent = '×';
      close.setAttribute('aria-label','Excluir aba '+tab.name);
      close.title = 'Excluir aba';
      if (tab.id === activeTab.id) {
        item.classList.add('is-active');
        label.setAttribute('aria-current','page');
      }
      label.onclick = event => {
        clearTimeout(activationTimer);
        if (tab.id === activeTab.id || event.detail > 1) return;
        if (event.detail === 0) switchTo(tab);
        else activationTimer = setTimeout(() => switchTo(tab),450);
      };
      label.ondblclick = () => openEditor(tab);
      label.onkeydown = event => {
        if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          event.preventDefault();
          clearTimeout(activationTimer);
          moveTab(tab,tabsState.tabs.indexOf(tab)+(event.key === 'ArrowLeft' ? -1 : 1),true);
          return;
        }
        if (event.key !== 'F2') return;
        event.preventDefault();
        openEditor(tab);
      };
      close.onclick = () => {
        clearTimeout(activationTimer);
        deleting = tab;
        deleteButton = close;
        byId('delete-schedule-message').textContent = 'A escala e as configurações da aba “'+tab.name+'” serão excluídas deste navegador.';
        dialog.showModal();
      };
      item.append(label,close);
      return item;
    }));
  }
  function openEditor(tab) {
    clearTimeout(activationTimer);
    renaming = tab;
    editor.hidden = false;
    input.value = tab?.name ?? 'Escala '+(tabsState.tabs.length+1);
    input.focus();
    input.select();
  }
  byId('add-schedule-tab').onclick = () => openEditor();
  byId('cancel-schedule-tab').onclick = () => { editor.hidden = true; };
  byId('cancel-delete-schedule').onclick = () => dialog.close();
  dialog.onclose = () => {
    deleting = undefined;
    if (deleteButton?.isConnected) deleteButton.focus();
  };
  byId('confirm-delete-schedule').onclick = () => {
    if (!deleting) return;
    const id = deleting.id;
    const index = tabsState.tabs.findIndex(tab => tab.id === id);
    if (index<0) { dialog.close(); return; }
    const previousTabs = tabsState.tabs;
    const previousActive = tabsState.active;
    tabsState.tabs = previousTabs.filter(tab => tab.id !== id);
    if (!tabsState.tabs.length) tabsState.tabs.push({id:crypto.randomUUID(),name:'Escala 1'});
    const next = tabsState.tabs[Math.min(index,tabsState.tabs.length-1)];
    if (id === activeTab.id) tabsState.active = next.id;
    if (!persist()) {
      tabsState.tabs = previousTabs;
      tabsState.active = previousActive;
      dialog.close();
      return;
    }
    for (const key of ['escala5x2-v1','escala5x2-default-parameters','escala5x2-business-hours','escala5x2-shift-hours','escala5x2-shift-hours-v2','escala5x2-holiday-staff-limits']) {
      localStorage.removeItem(tabStorageKey(key,id));
    }
    localStorage.removeItem(tabStorageKey('escala5x2-gerada',id));
    if (renaming?.id === id) editor.hidden = true;
    dialog.close();
    if (id === activeTab.id) navigate(next);
    else {
      renderTabs();
      list.querySelector('[aria-current="page"]')?.focus();
      status.textContent = 'Aba excluída.';
    }
  };
  editor.onsubmit = event => {
    event.preventDefault();
    const name = input.value.trim();
    if (!name) {
      status.textContent = 'Informe um nome para a aba.';
      input.focus();
      return;
    }
    if (renaming) {
      const old = renaming.name;
      renaming.name = name;
      if (!persist()) { renaming.name = old; return; }
      renderTabs();
      editor.hidden = true;
      status.textContent = 'Aba renomeada.';
      return;
    }
    const tab = {id:crypto.randomUUID(),name};
    try {
      const standard = localStorage.getItem(tabStorageKey('escala5x2-default-parameters'));
      if (standard) localStorage.setItem(tabStorageKey('escala5x2-default-parameters',tab.id),standard);
    } catch {
      status.textContent = 'Não foi possível iniciar uma nova aba neste navegador.';
      return;
    }
    tabsState.tabs.push(tab);
    if (!switchTo(tab)) {
      tabsState.tabs.pop();
      localStorage.removeItem(tabStorageKey('escala5x2-default-parameters',tab.id));
    }
  };
  tabsState.active = activeTab.id;
  renderTabs();
}
function restoreDefaultTeam(team,savedPeople) {
  const remaining = [...savedPeople];
  return team.map(person => {
    let index = remaining.findIndex(saved => saved.name === person.name && saved.role === person.role && currentShiftLabel(saved.shift) === currentShiftLabel(person.shift));
    if (index<0) index = remaining.findIndex(saved => saved.name === person.name && saved.role === person.role);
    const saved = index<0 ? undefined : remaining.splice(index,1)[0];
    return {...saved,...person};
  });
}

let result;
let generatedFingerprint;
const shiftHoursStorage = 'escala5x2-shift-hours-v2';
const shiftPreset = (start,leave,back,end) => ({periods:[[start,end]],lunch:[leave,back]});
const intermediateHours = shiftPreset('08:00','12:00','13:30','17:54');
const defaultShiftHours = {
  [shifts[0]]:shiftPreset('07:00','12:36','14:06','16:54'),
  [shifts[1]]:shiftPreset('12:36','15:24','16:54','22:30'),
  [shifts[2]]:intermediateHours,
  [shifts[2]+' — Balconista']:shiftPreset('08:30','12:30','14:30','18:54'),
  [shifts[2]+' — WhatsApp']:shiftPreset('09:00','13:00','15:00','19:24'),
  [shifts[0]+' — Entregador']:shiftPreset('07:00','12:06','13:36','16:54'),
  [shifts[1]+' — Entregador']:shiftPreset('12:06','15:24','16:54','22:00'),
  [exceptionalShift]:intermediateHours,
  'Farmacêutico(a)':intermediateHours
};
let shiftHours = {...defaultShiftHours};
try {
  const saved = JSON.parse(localStorage.getItem(tabStorageKey(shiftHoursStorage))) ??
    (defaultParameters?.shiftHoursVersion===2 ? defaultParameters.shiftHours : {});
  Object.assign(shiftHours,saved);
} catch {}
let draggedRow;
let insertion;
const absencesByRow = new WeakMap();
const pendingRestByRow = new WeakMap();
const medicalDatesByRow = new WeakMap();
const historyByRow = new WeakMap();
const historyShiftsByRow = new WeakMap();
let importedRange = stored?.importedRange ?? null;
const overridesByRow = new WeakMap();
let holidays = new Set(stored?.holidays ?? []);
let closedHolidayDays = new Set(stored?.closedHolidayDays ?? []);
let settingsSequence = 0;
const generalServicesRole = 'Serviços gerais';
// Only roles represented by the team (including explicit dated assignments)
// should create staffing obligations; a relief preference alone does not
// introduce a new department in a single-role schedule.
function hasCoverageRole(people,role) {
  return people.some(person => person.role===role ||
    Object.values(person.roleOverrides ?? {}).includes(role)) ||
    (new Set(people.map(person=>person.role)).size>1 && people.some(person=>coversRole(person,role)));
}
function generalServicesOnly(people) {
  return people.length>0 && people.every(person => person.role===generalServicesRole);
}
const deliveryRole = 'Entregador';
const outsourcedDeliveryRole = 'Entregador Terceirizado';
const teamRoles = [
  ['Balconista','Balconistas'],['Caixa','Caixas'],['WhatsApp','WhatsApp'],[pharmacistRole,'Farmacêuticos(as)'],[deliveryRole,'Entregadores'],[outsourcedDeliveryRole,'Entregadores terceirizados'],
  [generalServicesRole,generalServicesRole]
];
function isTeamRole(role) {
  return teamRoles.some(([value]) => value === role);
}
const counterAndCashRelief = 'Balcão e caixa';
function reliefTargets(value) {
  if (value===counterAndCashRelief) return ['Caixa','Balconista'];
  return isTeamRole(value) && value!==outsourcedDeliveryRole ? [value] : [];
}
function coversRole(person,role) {
  return reliefTargets(person.reliefRole).includes(role);
}
function teamRows() {
  return [...byId('people').querySelectorAll('.person')];
}
function teamGroup(role) {
  const list = byId('people');
  const index = role ? teamRoles.findIndex(([value]) => value === role) : teamRoles.length;
  const found = [...list.children].find(group => Number(group.dataset.roleIndex) === index);
  if (found) return found;
  const group = document.createElement('div');
  group.className = 'team-group';
  group.dataset.roleIndex = index;
  const title = document.createElement('h3');
  title.textContent = teamRoles[index]?.[1] ?? 'Função pendente';
  const rows = document.createElement('div');
  rows.className = 'team-card-list';
  group.append(title,rows);
  const next = [...list.children].find(item => Number(item.dataset.roleIndex) > index);
  list.insertBefore(group,next ?? null);
  return group;
}
function placeTeamMember(row,role) {
  const previous = row.parentElement;
  const target = teamGroup(role).querySelector('.team-card-list');
  if (previous !== target) target.append(row);
  if (previous && !previous.children.length) previous.parentElement.remove();
}
function removeTeamMember(row,role,name,focusTarget) {
  const list = row.parentElement;
  const position = [...list.children].indexOf(row);
  const next = row.nextElementSibling;
  const previous = row.previousElementSibling;
  row.remove();
  if (!list.children.length) list.parentElement.remove();
  markSchedulePending();

  const notice = document.createElement('div');
  notice.className = 'team-removal-notice';
  const message = document.createElement('span');
  message.setAttribute('role','status');
  message.textContent = name ? name+' foi removido da escala.' : 'Funcionário removido da escala.';
  const undo = document.createElement('button');
  undo.type = 'button';
  undo.textContent = 'Desfazer';
  if (name) undo.setAttribute('aria-label','Desfazer a remoção de '+name);
  notice.append(message,undo);
  byId('team-removal-notices').append(notice);
  undo.focus({preventScroll:true});
  const timeout = setTimeout(() => {
    if (document.activeElement===undo) byId('add').focus({preventScroll:true});
    notice.remove();
  },5000);

  undo.onclick = () => {
    clearTimeout(timeout);
    const target = teamGroup(role).querySelector('.team-card-list');
    if (next?.parentElement===target) next.before(row);
    else if (previous?.parentElement===target) previous.after(row);
    else target.insertBefore(row,target.children[position] ?? null);
    notice.remove();
    markSchedulePending();
    focusTarget.focus();
  };
}
function addPerson(person = {name:'', role:'Balconista'}, open = false) {
  const row = document.createElement('div');
  row.className = 'person';
  historyByRow.set(row,person.history ?? {});
  historyShiftsByRow.set(row,person.historyShifts ?? {});
  row.innerHTML = '<div class="person-header"><button type="button" class="drag-handle" draggable="true" aria-label="Mover funcionário" aria-describedby="reorder-hint">↕</button><span class="person-identity"><span class="person-title"></span><span class="person-shift"></span></span><button type="button" class="configure-person"><span aria-hidden="true">⚙︎</span></button></div><div class="person-settings" hidden><fieldset class="person-setting-group person-profile"><legend>Cadastro</legend><div class="person-profile-fields"><label class="person-name-field">Nome<input data-field="name" placeholder="Nome" required maxlength="80"></label><label>Função<select data-field="role" required><option value="" disabled>Selecione a função</option>'+teamRoles.map(([value]) => '<option>'+value+'</option>').join('')+'</select></label><label>Turno<select data-field="shift">'+shifts.map(shift => '<option>'+shift+'</option>').join('')+'</select></label></div></fieldset></div>';
  const settings = row.querySelector('.person-settings');
  const name = settings.querySelector('[data-field="name"]');
  const role = settings.querySelector('[data-field="role"]');
  const shift = settings.querySelector('[data-field="shift"]');
  const exceptionDays = document.createElement('fieldset');
  exceptionDays.className = 'person-setting-group exceptional-weekend';
  exceptionDays.innerHTML = '<legend>Considerar também:</legend>'+
    '<label class="sunday-option"><input type="checkbox" data-field="exceptional-saturday">Sábado</label>'+
    '<label class="sunday-option"><input type="checkbox" data-field="exceptional-sunday">Domingo</label>'+
    '<label class="sunday-option"><input type="checkbox" data-field="exceptional-holiday">Feriado</label>';
  exceptionDays.querySelector('[data-field="exceptional-saturday"]').checked = person.exceptionalSaturday===true;
  exceptionDays.querySelector('[data-field="exceptional-sunday"]').checked = person.exceptionalSunday===true;
  exceptionDays.querySelector('[data-field="exceptional-holiday"]').checked = person.exceptionalHoliday===true;
  settings.querySelector('.person-profile').after(exceptionDays);
  function updateExceptionalDays() {
    exceptionDays.hidden=shift.value!==exceptionalShift;
    for (const input of exceptionDays.querySelectorAll('input')) input.disabled=exceptionDays.hidden;
  }
  const title = row.querySelector('.person-title');
  const shiftBadge = row.querySelector('.person-shift');
  const toggle = row.querySelector('.configure-person');
  const handle = row.querySelector('.drag-handle');
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'remove-person';
  remove.textContent = 'Remover funcionário';
  remove.onclick = () => removeTeamMember(row,role.value,name.value.trim(),toggle);
  settings.id = 'person-settings-'+(++settingsSequence);
  toggle.setAttribute('aria-controls',settings.id);
  name.value = person.name;
  role.value = isTeamRole(person.role) ? person.role : '';
  role.onchange = () => {
    placeTeamMember(row,role.value);
    pharmacistOff.hidden = role.value!==pharmacistRole;
    syncPersonShift();
    updateReliefSettings();
    role.focus();
  };
  const savedShift = currentShiftLabel(person.shift);
  shift.value = shifts.includes(savedShift) ? savedShift : shifts[3];
  function updateTitle() {
    title.textContent = name.value.trim() || 'Novo funcionário';
  }
  function updateShiftBadge() {
    shiftBadge.textContent = shift.value === shifts[3] ? 'Sem turno' : shift.value;
  }
  function syncPersonShift() {
    const pharmacist = role.value===pharmacistRole;
    for (const option of shift.options) {
      option.disabled = (option.value===pharmacistRole)!==pharmacist;
      option.hidden = option.disabled;
    }
    if (pharmacist) shift.value = pharmacistRole;
    else if (shift.value===pharmacistRole) shift.value = shifts[3];
    updateShiftBadge();
    updateExceptionalDays();
  }
  shift.onchange = () => { updateShiftBadge(); updateExceptionalDays(); };
  syncPersonShift();
  function setOpen(expanded) {
    settings.hidden = !expanded;
    const label = expanded ? 'Fechar configurações' : 'Configurar funcionário';
    toggle.setAttribute('aria-label',label);
    toggle.title = label;
    toggle.setAttribute('aria-expanded',String(expanded));
  }
  name.oninput = updateTitle;
  toggle.onclick = () => setOpen(settings.hidden);
  settings.addEventListener('invalid',() => setOpen(true),true);
  updateTitle();
  setOpen(open || !role.value);
  handle.ondragstart = event => {
    draggedRow = row;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain',name.value);
  };
  handle.ondragend = () => {
    clearInsertion();
    draggedRow = undefined;
  };
  handle.onkeydown = event => {
    if (!event.altKey || !['ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const down = event.key === 'ArrowDown';
    const target = down ? row.nextElementSibling : row.previousElementSibling;
    if (target) movePerson(row,target,down);
  };
  const sundayOption = document.createElement('label');
  sundayOption.className = 'sunday-option';
  const sundayInput = document.createElement('input');
  sundayInput.type = 'checkbox';
  sundayInput.dataset.field='flex-sunday';
  sundayInput.checked = person.flexSunday === true && person.flexThirdSunday !== true;
  sundayOption.append(sundayInput,'Até 2 domingos seguidos, se necessário no rodízio');
  settings.querySelector('.person-profile').append(remove);
  const rotation = document.createElement('fieldset');
  rotation.className = 'person-setting-group';
  const rotationTitle = document.createElement('legend');
  rotationTitle.textContent = 'Rodízio de domingos';
  const thirdSundayOption = document.createElement('label');
  thirdSundayOption.className = 'sunday-option';
  thirdSundayOption.innerHTML = '<input type="checkbox" data-field="flex-third-sunday">Até 3 domingos seguidos, se necessário no rodízio';
  const thirdSundayInput = thirdSundayOption.querySelector('input');
  thirdSundayInput.checked = person.flexThirdSunday === true;
  sundayInput.addEventListener('change',() => {
    if (sundayInput.checked) thirdSundayInput.checked = false;
  });
  thirdSundayInput.addEventListener('change',() => {
    if (thirdSundayInput.checked) sundayInput.checked = false;
  });
  rotation.append(rotationTitle,sundayOption,thirdSundayOption);
  settings.append(rotation);
  const pharmacistOff = document.createElement('fieldset');
  pharmacistOff.className = 'person-setting-group';
  pharmacistOff.hidden = role.value!==pharmacistRole;
  pharmacistOff.innerHTML = '<legend>Folgas de Farmacêutico(a)</legend><label class="sunday-option"><input type="checkbox" data-field="weekends-off">Folga todos os sábados e domingos</label><label class="sunday-option"><input type="checkbox" data-field="holidays-off">Folga todos os feriados</label>';
  pharmacistOff.querySelector('[data-field="weekends-off"]').checked = person.weekendsOff === true;
  pharmacistOff.querySelector('[data-field="holidays-off"]').checked = person.holidaysOff === true;
  pharmacistOff.onchange = saveTabDraft;
  settings.append(pharmacistOff);
  absencesByRow.set(row,addAbsenceEditor(settings,person.requiredOff ?? [],{
    title:'Folgas agendadas',dateLabel:'Data da folga agendada',label:'folga agendada',button:'Marcar folga'
  }));
  pendingRestByRow.set(row,addAbsenceEditor(settings,person.pendingRest ?? [],{
    title:'Folgas pendentes',dateLabel:'Data da folga pendente',label:'folga pendente',button:'Marcar folga pendente'
  }));
  medicalDatesByRow.set(row,addAbsenceEditor(settings,person.medicalDates ?? [],{
    title:'Atestados',dateLabel:'Início do atestado',endLabel:'Fim do atestado',label:'atestado',button:'Marcar atestado'
  }));
  addShiftOverrideEditor(row,settings,Object.fromEntries(
    Object.entries(person.shiftOverrides ?? {}).map(([day,shift]) => [day,currentShiftLabel(shift)])
  ),person.roleOverrides);
  const shiftPriority = document.createElement('fieldset');
  shiftPriority.className = 'person-setting-group';
  shiftPriority.innerHTML = '<legend>Preferência de turno</legend>'+
    '<label class="sunday-option"><input type="checkbox" data-field="shift-preference" value="split">Prioridade para turno intermediário</label>'+
    '<label class="sunday-option"><input type="checkbox" data-field="shift-preference" value="regular">Priorizar 1º ou 2º turno</label>'+
    '<label class="sunday-option"><input type="checkbox" data-field="shift-preference" value="first">Priorizar 1º turno</label>'+
    '<label class="sunday-option"><input type="checkbox" data-field="shift-preference" value="second">Priorizar 2º turno</label>';
  const preferenceInputs = [...shiftPriority.querySelectorAll('input')];
  for (const input of preferenceInputs) {
    input.checked = person.shiftPreference===input.value;
    input.onchange = () => {
      if (input.checked) for (const other of preferenceInputs) other.checked = other===input;
      saveTabDraft();
    };
  }
  settings.append(shiftPriority);
  const personalDays = document.createElement('fieldset');
  personalDays.className = 'person-setting-group';
  personalDays.innerHTML = '<legend>Não folga nos dias:</legend>';
  for (const [day,name] of ['Segunda','Terça','Quarta','Quinta','Sexta','Sábado'].entries()) {
    const label = document.createElement('label');
    label.className = 'sunday-option';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset.personalNoOffDay = day;
    input.checked = person.personalNoOffDays?.includes(day) ?? false;
    label.append(input,name);
    personalDays.append(label);
  }
  personalDays.onchange = saveTabDraft;
  settings.append(personalDays);
  const fixedDays = document.createElement('fieldset');
  fixedDays.className = 'person-setting-group';
  fixedDays.innerHTML = '<legend>Folgas fixas nos dias:</legend><p class="small">Repetidas toda semana. Contam nas duas folgas regulares; folgas agendadas têm prioridade. As folgas fixas têm prioridade sobre o rodízio de fins de semana.</p>';
  for (const [day,name] of weekdayNames.entries()) {
    const label = document.createElement('label');
    label.className = 'sunday-option';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset.fixedOffDay = day;
    input.checked = person.fixedOffDays?.includes(day) ?? false;
    label.append(input,name);
    fixedDays.append(label);
  }
  fixedDays.onchange = saveTabDraft;
  settings.append(fixedDays);
  const shiftRestrictions = document.createElement('fieldset');
  shiftRestrictions.className = 'person-setting-group';
  shiftRestrictions.innerHTML = '<legend>Cobertura de outros turnos</legend><p class="small">Restrições válidas de segunda a sexta, exceto feriados.</p>';
  for (const [index,value] of shifts.slice(0,3).entries()) {
    const label = document.createElement('label');
    label.className = 'sunday-option';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset.blockedShift = value;
    input.checked = person.blockedShifts?.includes(value) ?? false;
    label.append(input,'Não cobre '+(index===2 ? 'turno intermediário' : value));
    shiftRestrictions.append(label);
  }
  function updateShiftRestrictions() {
    shiftRestrictions.hidden = !shifts.slice(0,3).includes(shift.value);
    for (const input of shiftRestrictions.querySelectorAll('input')) {
      input.disabled = shiftRestrictions.hidden || input.dataset.blockedShift===shift.value;
      input.parentElement.hidden = input.disabled;
    }
  }
  shift.addEventListener('change',updateShiftRestrictions);
  role.addEventListener('change',updateShiftRestrictions);
  shiftRestrictions.onchange = saveTabDraft;
  updateShiftRestrictions();
  settings.append(shiftRestrictions);
  const whatsappSettings = document.createElement('fieldset');
  whatsappSettings.className = 'person-setting-group';
  whatsappSettings.innerHTML = '<legend>WhatsApp</legend><label class="sunday-option"><input type="checkbox" data-field="no-whatsapp-support">Não cobre WhatsApp</label>';
  whatsappSettings.querySelector('input').checked = person.noWhatsappSupport === true;
  whatsappSettings.onchange = saveTabDraft;
  settings.append(whatsappSettings);
  const relief = document.createElement('fieldset');
  relief.className = 'person-setting-group relief-settings';
  relief.innerHTML = '<legend>Folguista</legend><label class="sunday-option"><input type="checkbox" data-field="relief-enabled">Ativar cobertura de folgas</label><label>Função que cobre<select data-field="relief-role"></select></label>';
  const reliefEnabled = relief.querySelector('[data-field="relief-enabled"]');
  const reliefRole = relief.querySelector('[data-field="relief-role"]');
  for (const value of [...teamRoles.map(([role]) => role).filter(role => role!==outsourcedDeliveryRole),counterAndCashRelief]) {
    const option = document.createElement('option');
    option.value = option.textContent = value;
    reliefRole.append(option);
  }
  reliefEnabled.checked = reliefTargets(person.reliefRole).length>0;
  reliefRole.value = reliefEnabled.checked ? person.reliefRole : 'Caixa';
  const whatsappNote = document.createElement('p');
  whatsappNote.className = 'small';
  whatsappNote.id = settings.id+'-whatsapp-note';
  whatsappNote.textContent = 'O folguista de WhatsApp também atua nessa função ao cobrir folgas aos sábados, domingos e feriados, conforme a cobertura da escala.';
  relief.append(whatsappNote);
  const deliveryNote = document.createElement('p');
  deliveryNote.className = 'person-setting-group small';
  deliveryNote.textContent = 'Cobre folgas de entregadores sem obrigação de duas folgas na semana. Pode trabalhar até três domingos seguidos. Trabalho em feriado não gera folga compensatória. Nos dias sem cobertura, fica sem expediente.';
  settings.append(deliveryNote);
  function updateReliefSettings() {
    const outsourced = role.value===outsourcedDeliveryRole;
    relief.hidden = outsourced;
    rotation.hidden = outsourced;
    deliveryNote.hidden = !outsourced;
    reliefRole.disabled = !reliefEnabled.checked;
    whatsappNote.hidden = !reliefEnabled.checked || reliefRole.value !== 'WhatsApp';
    if (whatsappNote.hidden) reliefRole.removeAttribute('aria-describedby');
    else reliefRole.setAttribute('aria-describedby',whatsappNote.id);
  }
  reliefEnabled.onchange = reliefRole.onchange = () => { updateReliefSettings(); saveTabDraft(); };
  updateReliefSettings();
  settings.append(relief);
  const vacation = document.createElement('fieldset');
  vacation.className = 'person-setting-group vacation-settings';
  vacation.innerHTML = '<legend>Férias</legend><div class="time-pair"><label>Início<input type="date" data-field="vacation-start"></label><label>Fim<input type="date" data-field="vacation-end"></label></div>';
  vacation.querySelector('[data-field="vacation-start"]').value = person.vacationStart ?? '';
  vacation.querySelector('[data-field="vacation-end"]').value = person.vacationEnd ?? '';
  settings.append(vacation);
  placeTeamMember(row,role.value);
  return name;
}
function addAbsenceEditor(settings,dates,{title,dateLabel,endLabel,label,button}) {
  const editor = document.createElement('section');
  editor.className = 'person-setting-group required-off';
  const startField = '<label>'+dateLabel+'<input type="date"></label>';
  const fields = endLabel
    ? '<div class="time-pair">'+startField+'<label>'+endLabel+'<input type="date"></label></div>'
    : startField;
  editor.innerHTML = '<p class="required-off-title"></p>'+fields+'<button type="button" class="mark-required">'+button+'</button><ul class="holiday-list"></ul><p class="small" role="status"></p>';
  settings.append(editor);
  const [input,endInput] = editor.querySelectorAll('input');
  const summary = editor.querySelector('.required-off-title');
  const list = editor.querySelector('ul');
  const message = editor.querySelector('[role="status"]');
  const mark = editor.querySelector('.mark-required');
  const selected = new Set(dates);
  function refresh() {
    const start = byId('start').value;
    const end = byId('end').value;
    input.min = start;
    input.max = end;
    if (endInput) {
      endInput.min = input.value || start;
      endInput.max = end;
    }
    mark.disabled = !start || !end || start > end;
    const current = [...selected].filter(date => date >= start && date <= end).sort();
    summary.textContent = title+' ('+current.length+')';
    const groups = [];
    for (const date of endInput ? [...selected].sort() : current) {
      const last = groups.at(-1);
      if (endInput && last && Date.parse(date)-Date.parse(last.at(-1))===DAY) last.push(date);
      else groups.push([date]);
    }
    list.replaceChildren(...groups.filter(group => group[0]<=end && group.at(-1)>=start).map(group => {
      const date = group[0];
      const dateText = formatDate(date)+(group.length>1 ? ' a '+formatDate(group.at(-1)) : '');
      const item = document.createElement('li');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remover';
      remove.setAttribute('aria-label','Remover '+label+' de '+dateText);
      remove.onclick = () => {
        for (const day of group) selected.delete(day);
        refresh();
        saveTabDraft();
        markSchedulePending();
        message.textContent = (endInput ? 'Atestado removido.' : 'Data removida.')+' Gere a escala para aplicar.';
        input.focus();
      };
      item.append(dateText,remove);
      return item;
    }));
  }
  mark.onclick = () => {
    const date = input.value;
    const end = endInput ? endInput.value : date;
    if (!date || !end || end<date || !input.checkValidity() || (endInput && !endInput.checkValidity())) {
      message.textContent = endInput
        ? 'Escolha o início e o fim do atestado dentro do período da escala. O fim deve ser igual ou posterior ao início.'
        : 'Escolha uma data dentro do período da escala.';
      return;
    }
    const days = [];
    for (let day=Date.parse(date);day<=Date.parse(end);day+=DAY) days.push(isoDate(day));
    if (days.every(day => selected.has(day))) {
      message.textContent = 'Essa data já está marcada.';
      return;
    }
    for (const day of days) selected.add(day);
    input.value = '';
    if (endInput) endInput.value = '';
    refresh();
    saveTabDraft();
    markSchedulePending();
    message.textContent = (endInput ? 'Atestado marcado.' : 'Data marcada.')+' Gere a escala para aplicar.';
  };
  if (endInput) input.onchange = () => { endInput.min = input.value || byId('start').value; };
  function submitOnEnter(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      mark.click();
    }
  }
  input.onkeydown = submitOnEnter;
  if (endInput) endInput.onkeydown = submitOnEnter;
  refresh();
  return {selected,refresh};
}
function addShiftOverrideEditor(row,settings,saved,savedRoles = {}) {
  const editor = document.createElement('section');
  editor.className = 'person-setting-group required-off';
  editor.innerHTML = '<p class="required-off-title">Turno por data</p><label>Data da mudança<input type="date"></label><label>Função nessa data<select data-override-role></select></label><label>Turno nessa data<select data-override-shift></select></label><button type="button">Marcar turno</button><ul class="holiday-list"></ul><p class="small" role="status"></p>';
  settings.append(editor);
  const date = editor.querySelector('input');
  const select = editor.querySelector('[data-override-shift]');
  const role = editor.querySelector('[data-override-role]');
  const mark = editor.querySelector('button');
  const list = editor.querySelector('ul');
  const status = editor.querySelector('[role="status"]');
  const selections = new Map(Object.entries(saved).filter(([,shift]) => [...shifts.slice(0,3),pharmacistRole].includes(shift)));
  const roles = new Map(Object.entries(savedRoles).filter(([day,role]) =>
    selections.has(day) && isTeamRole(role) && role!==outsourcedDeliveryRole));
  role.append(new Option('Função do cadastro',''));
  for (const [value] of teamRoles) {
    if (value!==outsourcedDeliveryRole) role.append(new Option(value,value));
  }
  function updateShifts(wanted = select.value) {
    const workedRole = role.value || row.querySelector('[data-field="role"]').value;
    const choices = workedRole===pharmacistRole ? [pharmacistRole] : shifts.slice(0,3);
    select.replaceChildren(...choices.map(shift => new Option(shift,shift)));
    if (choices.includes(wanted)) select.value = wanted;
  }
  role.onchange = () => updateShifts();
  row.querySelector('[data-field="role"]').addEventListener('change',() => updateShifts());
  updateShifts();
  function refresh() {
    date.min = byId('start').value;
    date.max = byId('end').value;
    mark.disabled = !date.min || !date.max || date.min > date.max;
    const visible = [...selections].filter(([day]) => day >= date.min && day <= date.max).sort();
    list.replaceChildren(...visible.map(([day,shift]) => {
      const item = document.createElement('li');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remover';
      remove.setAttribute('aria-label','Remover turno de '+formatDate(day));
      remove.onclick = () => {
        selections.delete(day);
        roles.delete(day);
        refresh();
        status.textContent = 'Turno removido.';
        markSchedulePending();
        date.focus();
      };
      item.append(formatDate(day)+' · '+shift+(roles.has(day) ? ' · '+roles.get(day) : ''),remove);
      return item;
    }));
  }
  date.onchange = () => {
    role.value = roles.get(date.value) ?? '';
    updateShifts(selections.get(date.value));
  };
  date.onkeydown = event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      mark.click();
    }
  };
  mark.onclick = () => {
    if (!date.value || !date.checkValidity()) {
      status.textContent = 'Escolha uma data dentro do período da escala.';
      return;
    }
    selections.set(date.value,select.value);
    if (role.value) roles.set(date.value,role.value);
    else roles.delete(date.value);
    date.value = '';
    role.value = '';
    updateShifts();
    refresh();
    status.textContent = 'Turno marcado.';
    markSchedulePending();
  };
  overridesByRow.set(row,{selections,roles,refresh});
  refresh();
}
function clearInsertion() {
  insertion?.target.classList.remove('insert-before','insert-after');
  insertion = undefined;
}
function insertionAt(rows,source,y) {
  const targets = [...rows].filter(row => row !== source);
  const next = targets.find(row => {
    const bounds = row.getBoundingClientRect();
    return y < bounds.top + bounds.height/2;
  });
  if (next) return {target:next,after:false};
  const last = targets.at(-1);
  return last ? {target:last,after:true} : undefined;
}
function movePerson(row,target,after) {
  if (row.parentElement !== target.parentElement) return;
  const siblings = row.parentElement;
  if (after) target.after(row);
  else target.before(row);
  row.querySelector('.drag-handle').focus();
  byId('reorder-status').textContent = (row.querySelector('[data-field="name"]').value || 'Funcionário')+' movido para a posição '+([...siblings.children].indexOf(row)+1)+' na função.';
  markSchedulePending();
}
function restrictedGroups(people,allowClerkCoverRest = false) {
  const cashiers = people.filter(person => person.role==='Caixa');
  return [
    {label:'Caixa',limit:1,members:cashiers},
    ...shifts.slice(0,3).map(shift => {
      const members = people.filter(person => person.role === 'Balconista' &&
        classifiedShift(person.shift,undefined,person.role) === shift);
      return {
        label:'Balconista — '+shift,shift,
        limit:members.length>=4 || shift===shifts[1] || (allowClerkCoverRest && shift===shifts[0]) ? 2 : 1,
        members
      };
    })
  ];
}
// The daily rest capacity follows explicit shift transfers. A worker assigned
// to a different shift fills a vacancy in the destination rather than the home shift.
function groupRestCapacity(group,people,date) {
  // Sundays with strict 2+2 coverage use the actual redistributed shifts.
  // A clerk moved to another shift is not a missing clerk in that shift.
  // The final Sunday coverage check remains mandatory.
  if (group.shift && strictWeekdayCoverage(date)) return group.members.length;
  if (group.shift && strictSundayCoverage() && cycleDay(date)%7===6 &&
      !effectiveBusinessHours(6,date).closed && !reducedClerkCountForDate(date)) return group.members.length;
  if (!group.shift || group.limit!==2) return group.limit;
  const iso=isoDate(date);
  let net=0;
  for (const person of people) {
    if (!person.shiftOverrides?.[iso] || onLeave(person,iso)) continue;
    const home=person.role==='Balconista' && classifiedShift(person.shift,undefined,person.role)===group.shift;
    const assigned=roleOnDate(person,iso)==='Balconista' &&
      classifiedShift(person.shiftOverrides[iso],date,'Balconista')===group.shift;
    net+=Number(assigned)-Number(home);
  }
  return Math.max(0,group.limit+net);
}
// Booked dates have priority over fixed rests. Two required weekly rests
// replace the draft cycle on that particular week, not every repeated cycle.
function datedDraftRest(person,pattern,date) {
  const sunday=sundayWeekStart(date);
  const required=Array.from({length:7},(_,i)=>sunday+i*DAY).filter(day=>
    fixedRestOn(person,day) || (scheduledRestOn(person,day) &&
      (!holidays.has(isoDate(day)) || cycleDay(day)%7===6)));
  if (required.length>=2) return required.includes(date);
  if (required.includes(date)) return true;
  if (requestedFixedRestOn(person,date) && !fixedRestOn(person,date)) return false;
  return Boolean(pattern[cycleDay(date)]);
}
function schedules(mode,flexSunday = false,workEverySunday = false,thirdSunday = false,reducedRest = false) {
  if (mode === 'sunday-off') {
    return weekdays.slice(0,6).map((_,i) => Array.from({length:CYCLE},(_,d) => d%7===i || d%7===6));
  }
  const pairs = weekdays.flatMap((_,a) => weekdays.flatMap((__,b) => a<b ? [[a,b]] : []));
  const sundayOff = pairs.filter(pair => pair.includes(6));
  const sundayOn = pairs.filter(pair => !pair.includes(6));
  function patterns(weeks) {
    const sundayFirst = weeks.flatMap(pair => [6,0,1,2,3,4,5].map(day => pair.includes(day)));
    const cycle = [...sundayFirst.slice(1),sundayFirst[0]];
    const size = cycle.length;
    const invalid = cycle.some((_,d) =>
      Array.from({length:6}, (_,i) => cycle[(d+i)%size]).every(off => !off) ||
      [0,1,2].every(i => cycle[(d+i)%size])
    );
    return invalid ? [] : [Array.from({length:CYCLE}, (_,d) => cycle[d%size])];
  }
  if (reducedRest) {
    return sundayOff.flatMap(first=>sundayOff.flatMap(second=>sundayOn.flatMap(work=>
      [...patterns([first,second,work]),...patterns([first,work,second]),...patterns([work,first,second])] )));
  }
  if (thirdSunday) {
    const available = sundayOn;
    return sundayOff.flatMap(off => available.flatMap(first =>
      available.flatMap(second => available.flatMap(third =>
        patterns([off,first,second,third]).flatMap(days =>
          [0,7,14,21].map(offset => days.map((_,d) => days[(d+offset)%CYCLE])))))));
  }
  if (workEverySunday) return sundayOn.flatMap(first => sundayOn.flatMap(second => patterns([first,second])));
  return sundayOff.flatMap(off => sundayOn.flatMap(first => flexSunday
    ? sundayOn.flatMap(second => patterns([off,first,second]).flatMap(days =>
      [0,7,14].map(offset => days.map((_,d) => days[(d+offset)%CYCLE]))
    ))
    : [...patterns([off,first]),...patterns([first,off])]
  ));
}
// On the mode with every Sunday off, alternate the other weekly rest
// when a booked Saturday cannot fit in a repeating single-week pattern.
function mixedSundayOffPatterns() {
  const days=[0,1,2,3,4,5];
  const cycles=[...days.flatMap(a=>days.map(b=>[a,b])),
    ...days.flatMap(a=>days.flatMap(b=>days.map(c=>[a,b,c])))];
  return cycles.filter(weekdays=>weekdays.includes(5) && weekdays.some(day=>day!==5))
    .map(weekdays=>Array.from({length:CYCLE},(_,d)=>d%7===6 ||
      d%7===weekdays[Math.floor(d/7)%weekdays.length]))
    .filter(pattern=>!pattern.some((_,d)=>[0,1,2].every(offset=>pattern[(d+offset)%CYCLE])));
}
function reducedSundayHoursEnabled(dates) {
  const sundays = dates.filter(({date}) => cycleDay(date)%7===6)
    .map(({date}) => effectiveBusinessHours(6,date))
    .filter(hours => !hours.closed);
  return sundays.length>0 && sundays.every(hours => reducedClerkHours(hours));
}
function scheduledSundayRest(person,date) {
  const iso=isoDate(date);
  return scheduledRestOn(person,date) || /^F[AO]$/.test(person.history?.[iso] ?? '');
}
function scheduledSundayRestPairs(person) {
  const dates=[...(person.markedOff ?? []),...Object.keys(person.history ?? {}).filter(iso=>/^F[AO]$/.test(person.history[iso]))]
    .map(iso=>Date.parse(iso)).filter(date=>cycleDay(date)%7===6);
  return [...new Set(dates.flatMap(date=>[date-7*DAY,date]))].sort((a,b)=>a-b);
}
// The individual fixed-rest configuration takes precedence over weekend rotation.
function mandatoryWeekendRestOn(person,date) {
  const weekday=cycleDay(date)%7;
  return (weekday>=5 && person.weekendsOff) ||
    (weekday===6 && person.role===generalServicesRole) || fixedRestOn(person,date);
}
function weekendRestExceptionOn(person,date) {
  return scheduledSundayRest(person,date) || mandatoryWeekendRestOn(person,date);
}
function reducedSundayRestPair(first,second) {
  return [first,second].every(date=>cycleDay(date)%7===6 &&
    reducedClerkHours(effectiveBusinessHours(6,date)));
}
function sundayRestPairException(person,first,second) {
  return weekendRestExceptionOn(person,first) || weekendRestExceptionOn(person,second) || reducedSundayRestPair(first,second);
}
function sundayRestPairApplies(person,first,second,mode) {
  if (mode!=='rotate' || person.role===outsourcedDeliveryRole) return false;
  return [first,second].every(date=>cycleDay(date)%7===6 &&
    !effectiveBusinessHours(6,date).closed && !holidayClosed(isoDate(date)) && !onLeave(person,isoDate(date))) &&
    !sundayRestPairException(person,first,second);
}
function saturdayRestPairApplies(person,first,second) {
  if (person.role===outsourcedDeliveryRole) return false;
  return [first,second].every(date=>cycleDay(date)%7===5 &&
    !effectiveBusinessHours(5,date).closed && !holidayClosed(isoDate(date)) && !onLeave(person,isoDate(date))) &&
    !weekendRestExceptionOn(person,first) && !weekendRestExceptionOn(person,second);
}
function weekendRestPairApplies(person,first,second,mode) {
  return saturdayRestPairApplies(person,first,second) || sundayRestPairApplies(person,first,second,mode);
}
function weekendRestPairs(person,dates,mode) {
  if (!dates.length || person.role===outsourcedDeliveryRole) return [];
  const start=dates[0].date;
  return dates.filter(day=>cycleDay(day.date)%7>=5).flatMap(day=>{
    const previous=day.date-7*DAY;
    return (previous>=start || person.history?.[isoDate(previous)]) && weekendRestPairApplies(person,previous,day.date,mode)
      ? [{previous,day}] : [];
  });
}
function reducedSundayTripleApplies(person,first,second,third,mode) {
  return mode==='rotate' && person.role!==outsourcedDeliveryRole &&
    reducedSundayRestPair(first,second) && reducedSundayRestPair(second,third) &&
    [first,second,third].every(date=>!holidayClosed(isoDate(date)) && !onLeave(person,isoDate(date)) &&
      !weekendRestExceptionOn(person,date));
}
function reducedSundayRestTriples(person,dates,mode) {
  if (!dates.length) return [];
  const start=dates[0].date;
  return dates.filter(day=>cycleDay(day.date)%7===6).flatMap(day=>{
    const previous=day.date-7*DAY, earlier=previous-7*DAY;
    return [earlier,previous].every(date=>date>=start || person.history?.[isoDate(date)]) &&
      reducedSundayTripleApplies(person,earlier,previous,day.date,mode) ? [{earlier,previous,day}] : [];
  });
}
function weekendRestDraftCheck(person,dates,pairs,mode) {
  const start=dates[0]?.date;
  const descriptor=date=>{
    if (date<start) return offOn(person,date);
    if (pendingRestOn(person,isoDate(date)) || pharmacistHolidayOff(person,isoDate(date))) return true;
    const sunday=sundayWeekStart(date);
    const mandatory=Array.from({length:7},(_,i)=>sunday+i*DAY).filter(day=>
      fixedRestOn(person,day) || (scheduledRestOn(person,day) &&
        (!holidays.has(isoDate(day)) || cycleDay(day)%7===6)));
    if (mandatory.length>=2) return mandatory.includes(date);
    if (mandatory.includes(date)) return true;
    if (requestedFixedRestOn(person,date) && !fixedRestOn(person,date)) return false;
    return cycleDay(date);
  };
  const tests=pairs.map(({previous,day})=>[descriptor(previous),descriptor(day.date)]);
  tests.push(...reducedSundayRestTriples(person,dates,mode).map(({earlier,previous,day})=>[descriptor(earlier),descriptor(previous),descriptor(day.date)]));
  return pattern=>tests.every(test=>test.some(d=>!(typeof d==='boolean'?d:pattern[d])));
}
function consecutiveWeekendRestConflict(schedule) {
  for (const person of schedule.people) {
    for (const {previous,day} of weekendRestPairs(person,schedule.dates,schedule.mode)) {
      if (offOn(person,previous) && offOn(person,day.date)) return {person,previous,day};
    }
    for (const {earlier,previous,day} of reducedSundayRestTriples(person,schedule.dates,schedule.mode)) {
      if ([earlier,previous,day.date].every(date=>offOn(person,date))) return {person,previous:earlier,day,triple:true};
    }
  }
}
function weekendRestError(conflict) {
  if (conflict.triple) {
    const error=new CoverageError(conflict.person.name+' ficaria de folga em três domingos consecutivos ('+
      formatDate(isoDate(conflict.previous),true)+' a '+formatDate(conflict.day.iso,true)+'). O expediente reduzido permite até dois domingos seguidos de folga, salvo folgas agendadas ou fixas.');
    error.sundayRestRule=true;
    return error;
  }
  const saturday=cycleDay(conflict.day.date)%7===5;
  const name=saturday?'sábados':'domingos';
  const error=new CoverageError(conflict.person.name+' ficaria de folga em dois '+name+' consecutivos ('+
    formatDate(isoDate(conflict.previous),true)+' e '+formatDate(conflict.day.iso,true)+
    '). Isso só é permitido se pelo menos um dos '+name+' for uma folga agendada ou fixa na configuração individual'+(saturday?'':', ou se ambos forem domingos de expediente reduzido')+'. Confira o CSV anterior e as opções de rodízio.');
  error.sundayRestRule=!saturday;
  error.saturdayRestRule=saturday;
  return error;
}
function scheduledSundayRestPatterns(person,options,dates) {
  const anchors = scheduledSundayRestPairs(person);
  if (!anchors.length) return [];
  const flexible = person.flexThirdSunday ? 3 : person.flexSunday || person.role==='WhatsApp' || reducedSundayHoursEnabled(dates) ? 2 : 1;
  const first = dates[0].date;
  const last = dates.at(-1).date;
  const sundays = Array.from({length:CYCLE/7},(_,index) => (sundayWeekStart(first)+index*7*DAY));
  const approved = new Set(anchors);
  const weekdaysAllowed = weekdays.slice(0,6).map((_,index) => index);
  const matches = new Map();
  for (const anchor of anchors) {
    const firstSunday = cycleDay(anchor);
    const secondSunday = cycleDay(anchor+7*DAY);
    // Retain the base pattern except for the two weeks affected by the scheduled rests.
    for (const base of options) {
      if (base[firstSunday] && base[secondSunday]) continue;
      for (const weekday of weekdaysAllowed) for (const nextWeekday of weekdaysAllowed) {
        const pattern = [...base];
        for (let offset=0;offset<7;offset++) {
          pattern[(firstSunday+offset)%CYCLE] = offset===0 || offset===weekday+1;
          pattern[(secondSunday+offset)%CYCLE] = offset===0 || offset===nextWeekday+1;
        }
        if ([...(person.markedOff ?? [])].some(iso => !scheduledRestException(person,Date.parse(iso)) &&
          !holidays.has(iso) && !pattern[cycleDay(Date.parse(iso))])) continue;
        if (dates.some(day => person.shiftOverrides?.[day.iso] && pattern[cycleDay(day.date)])) continue;
        const rests = date => pattern[cycleDay(date)];
        if (sundays.some(sunday => {
          if (sunday<first || sunday>last) return false;
          const next = sunday+7*DAY;
          if (next<=last && rests(sunday) && rests(next) && !approved.has(sunday)) return true;
          return Array.from({length:flexible+1},(_,index) => sunday+index*7*DAY)
            .every(date => date<=last && !rests(date));
        })) continue;
        if (pattern.some((_,index) =>
          [0,1,2].every(offset => pattern[(index+offset)%CYCLE]) ||
          [0,1,2,3,4,5].every(offset => !pattern[(index+offset)%CYCLE]))) continue;
        matches.set(pattern.map(Number).join(''),pattern);
      }
    }
  }
  return [...matches.values()];
}
const adjacentPatterns = new WeakMap();
function adjacentRestDays(pattern) {
  if (!adjacentPatterns.has(pattern)) {
    adjacentPatterns.set(pattern,pattern.reduce((count,off,day) =>
      count+Number(off && day%7!==5 && pattern[(day+1)%CYCLE]),0));
  }
  return adjacentPatterns.get(pattern);
}
function repeatedRestDays(days) {
  return days.reduce((total,off,index) =>
    total + Number(index%7<6 && off && days[(index+CYCLE-7)%CYCLE]),0);
}
function rotatingRestPatterns(patterns) {
  const varied = patterns.flatMap(base => {
    const days = [...base];
    function valid() {
      let work=0,rest=0;
      for (let i=-5;i<CYCLE;i++) {
        const off = days[(i+CYCLE)%CYCLE];
        rest = off ? rest+1 : 0;
        work = off ? 0 : work+1;
        if (rest>2 || work>5) return false;
      }
      return true;
    }
    for (let week=1;week<CYCLE/7;week++) {
      const start = week*7;
      const repeats = [0,1,2,3,4,5].filter(day => days[start+day] && days[start+day-7]);
      const alternatives = [0,1,2,3,4,5].filter(day => !days[start+day] && !days[start+day-7]);
      for (const off of repeats) {
        alternatives.some(day => {
          if (days[start+day]) return false;
          days[start+off] = false;
          days[start+day] = true;
          if (valid()) return true;
          days[start+day] = false;
          days[start+off] = true;
          return false;
        });
      }
    }
    return repeatedRestDays(days)<repeatedRestDays(base) ? [days] : [];
  });
  return [...varied,...patterns];
}
// General services keeps Sunday rest; rotate the second rest among every
// available weekday. Include fixed patterns as fallback for individual rules.
function generalServicesRestPatterns() {
  const patterns = [];
  function build(sequence,length) {
    if (sequence.length===length) {
      const pattern=Array.from({length:CYCLE},(_,d)=>d%7===6 ||
        d%7===sequence[Math.floor(d/7)%length]);
      if (!pattern.some((_,d)=>[0,1,2].every(i=>pattern[(d+i)%CYCLE]))) patterns.push(pattern);
      return;
    }
    for (let day=0;day<6;day++) if (!sequence.includes(day)) build([...sequence,day],length);
  }
  for (const length of [6,3,2,1]) build([],length);
  return patterns;
}
function servicesRotationCost(pattern) {
  const variety=new Set(pattern.flatMap((off,d)=>off && d%7<6 ? [d%7] : [])).size;
  return 1000*repeatedRestDays(pattern)-100*variety;
}
function alternatesSundays(days) {
  return days[6] !== days[13] && days[6] === days[20];
}
function preferFirstRest(weekday) {
  return weekday<6 && weekday!==4;
}
function coverageBuckets(person) {
  return [
    ['Equipe',1],
    ['Turno:'+person.shift,2],
    ['Função:'+person.role,2],
    ['Turno e função:'+person.shift+'/'+person.role,3]
  ];
}
function balanceDaysOff(people,available,groups,dates,mode) {
  const counts = new Map();
  const bucketsByPerson = new Map(people.map(person => [person,coverageBuckets(person).map(([key,weight]) => {
    if (!counts.has(key)) counts.set(key,Array(CYCLE).fill(0));
    return [counts.get(key),weight];
  })]));
  const groupByPerson = new Map();
  const reducedClerkDays = reducedClerkCycleDays(dates);
  for (const {members,limit} of groups) {
    const groupDays = Array(CYCLE).fill(0);
    for (const person of members) groupByPerson.set(person,{counts:groupDays,limit});
  }
  function update(person,days,delta) {
    const group = groupByPerson.get(person);
    days.forEach((off,d) => {
      if (!off) return;
      for (const [bucket] of bucketsByPerson.get(person)) bucket[d] += delta;
      if (group) group.counts[d] += delta;
    });
  }
  for (const person of people) update(person,person.days,1);
  const limitedWhatsAppDays = new Set(dates.filter(({date}) => requiredCashShifts(date,mode)).map(({date}) => cycleDay(date)));
  const whatsappSize = people.filter(person => person.role === 'WhatsApp').length;
  const clerkSize = people.filter(person => person.role==='Balconista').length;
  const closingSundays = new Set(dates.filter(({date}) =>
    clerkSunday(date,mode)).map(({date}) => cycleDay(date)));
  const coverageByDay = weekdays.map((_,day) => coverageSlots(day));
  const shiftCoverage = coverageByDay.map(slots =>
    new Map(shifts.slice(0,3).map(shift => [shift,slotsForShift(shift,slots)]))
  );
  const dailyImpact = new Map(people.map(person => [person,shiftCoverage.map(coverage => {
    const slots = coverage.get(person.shift) ?? [];
    const peers = people.filter(other => other.role === person.role);
    return slots.reduce((sum,slot) => sum + 1/peers.filter(other => coverage.get(other.shift)?.includes(slot)).length,0)/4;
  })]));

  // Reavaliar padrões individuais após alocar todos os grupos.
  for (let pass=0;pass<12;pass++) {
    let changed = false;
    for (const person of people) {
      const current = person.days;
      const group = groupByPerson.get(person);
      update(person,current,-1);
      const weights = Array.from({length:CYCLE}, (_,d) => {
        if (sundayOff(mode,d)) return 0;
        const offInGroup = group?.counts[d] ?? 0;
        if (group && offInGroup >= group.limit && !(person.role==='Balconista' && reducedClerkDays.has(d))) return Infinity;
        const coverage = bucketsByPerson.get(person).reduce((sum,[bucket,weight]) => sum+bucket[d]*weight,0);
        const whatsappWorking = whatsappSize-(counts.get('Função:WhatsApp')?.[d] ?? 0);
        let whatsappPenalty = 0;
        if (person.role === 'WhatsApp') {
          if (whatsappWorking <= 4) whatsappPenalty = 1000;
          else if (whatsappWorking === 5) whatsappPenalty = 50;
          else if (limitedWhatsAppDays.has(d)) whatsappPenalty = -1000;
        }
        const clerksWorking = clerkSize-(counts.get('Função:Balconista')?.[d] ?? 0);
        const closingPenalty = person.role==='Balconista' && closingSundays.has(d) && clerksWorking<=4 ? 250 : 0;
        const firstRest = preferFirstRest(d%7) && counts.get('Equipe')[d]===0 ? -45 : 0;
        return coverage + firstRest + offInGroup*100 + (dailyImpact.get(person)[d%7] ?? 0) + whatsappPenalty + closingPenalty;
      });
      const cost = days => days.reduce((sum,off,d) => off ? sum+weights[d] : sum,
        40*adjacentRestDays(days)+(person.role===generalServicesRole ? servicesRotationCost(days) : 0));
      let best = current;
      let bestCost = cost(current);
      for (const candidate of available.get(person)) {
        const candidateCost = cost(candidate);
        if (candidateCost >= bestCost) continue;
        best = candidate;
        bestCost = candidateCost;
      }
      person.days = best;
      update(person,best,1);
      changed ||= best !== current;
    }
    if (!changed) break;
  }
}
function sundayOff(mode,cycle) {
  return mode === 'sunday-off' && cycle%7 === 6;
}
function requestedFixedRestOn(person,date) {
  return person.fixedOffDays?.includes(cycleDay(date)%7) ?? false;
}
// Scheduled days take the two regular rest slots before recurring fixed days.
// A weekday holiday that was explicitly booked remains an extra holiday rest,
// as in the existing weekly holiday rules; a fixed day on a holiday counts normally.
function displacedFixedRests(person,date) {
  if (!person.fixedOffDays?.length || !person.markedOff?.size) return [];
  const sunday = sundayWeekStart(date);
  const week = Array.from({length:7},(_,index) => sunday+index*DAY);
  const fixed = week.filter(day => requestedFixedRestOn(person,day));
  const booked = week.filter(day => scheduledRestOn(person,day) &&
    (!holidays.has(isoDate(day)) || cycleDay(day)%7===6 || requestedFixedRestOn(person,day)));
  const remaining = Math.max(0,2-booked.length);
  return fixed.filter(day => !booked.includes(day)).slice(remaining);
}
function fixedRestOn(person,date) {
  return requestedFixedRestOn(person,date) && !displacedFixedRests(person,date).includes(date);
}
function fixedRestRequiresSundayException(person) {
  return person.fixedOffDays?.includes(6) || person.fixedOffDays?.length===2;
}
function fixedRestOverridesSunday(person,pattern=person.days) {
  return person.weekendsOff || person.role===generalServicesRole || fixedRestRequiresSundayException(person) || (person.fixedOffDays?.length && pattern &&
    pattern.every((off,day) => day%7!==6 || off===pattern[6]));
}
function scheduledRestOn(person,date) {
  return person.markedOff?.has(isoDate(date)) ?? false;
}
function personalRestBlocked(person,date) {
  return !scheduledRestOn(person,date) && (person.personalNoOffDays?.includes(cycleDay(date)%7) ?? false);
}
function scheduledRestException(person,date) {
  return scheduledRestOn(person,date) && (allStaffWorkDay(date) || person.personalNoOffDays?.includes(cycleDay(date)%7) || displacedFixedRests(person,date).length>0);
}
function allStaffWorkDay(date) {
  return !holidays.has(isoDate(date)) && blockedOffDays.has(cycleDay(date)%7);
}
const clerkPatterns = new Map([
  ['3-3',[3,3,0]],['2-1-2',[2,2,1]],['2-2',[2,2,0]],
  ['1-1-1',[1,1,1]],['1-1',[1,1,0]],['1',[1,0,0]]
]);
const clerkDays = ['saturday','sunday','holiday'];
const isItapipocaTwo = /^ITAPIPOCA(?:\s+LOJA)?\s+2$/i.test(activeTab.name.trim());
let clerkRecommendations = {strictSunday:isItapipocaTwo,noConsecutiveHolidayOff:isItapipocaTwo,
  strictSaturday:/^ITAPIPOCA(?:\s+LOJA)?\s+1$/i.test(activeTab.name.trim()),
  strictWeekday:/^ITAPIPOCA(?:\s+LOJA)?\s+1$/i.test(activeTab.name.trim()),
  ...(stored?.clerkRecommendations ?? defaultParameters?.clerkRecommendations)};
function strictSundayCoverage() { return clerkRecommendations.strictSunday===true && clerkRecommendations.sunday==='2-2'; }
function strictWeekdayCoverage(date) {
  const weekday=cycleDay(date)%7;
  return clerkRecommendations.strictWeekday===true && weekday<5 &&
    !holidays.has(isoDate(date)) && !effectiveBusinessHours(weekday,date).closed &&
    !staggeredLunchDay(date) && !reducedClerkCountForDate(date);
}
function strictSaturdayCount() { return clerkPatterns.get(clerkRecommendations.saturday)?.reduce((sum,n)=>sum+n,0) ?? 4; }
function strictSaturdayCoverage(date) {
  return clerkRecommendations.strictSaturday===true && ['2-1-2','2-2'].includes(clerkRecommendations.saturday) &&
    cycleDay(date)%7===5 && !holidays.has(isoDate(date)) &&
    !effectiveBusinessHours(5,date).closed && !reducedClerkCountForDate(date);
}

const continuousClerkDates = new Set();
const reducedClerkOptions = ['1','2','3'];
function reducedClerkHours(hours) {
  if (hours.closed || !hours.open || !hours.close) return false;
  const duration = (minutesOfDay(hours.close)-minutesOfDay(hours.open)+1440)%1440;
  return (duration>=360 && duration<=504) || (hours.open==='07:00' && hours.close==='16:24');
}
function reducedClerkCount(day) {
  const saved = clerkRecommendations[day+'Reduced'];
  if (reducedClerkOptions.includes(saved)) return Number(saved);
  const previous = clerkPatterns.get(clerkRecommendations[day]);
  return previous ? Math.min(3,previous.reduce((sum,count) => sum+count,0)) : 2;
}
function reducedClerkCountForDate(date) {
  if (!reducedClerkHours(effectiveBusinessHours(cycleDay(date)%7,date))) return null;
  const day = specialStaffDay(date) ?? (staggeredLunchDay(date) ? 'holiday' : undefined);
  return day ? reducedClerkCount(day) : null;
}
function reducedClerkCycleDays(dates) {
  return new Set(dates.filter(({date}) => reducedClerkCountForDate(date))
    .map(({date}) => cycleDay(date)));
}
function setupClerkRecommendations() {
  const detail = byId('clerk-recommendation-detail');
  detail.textContent = '';
  for (const [id,key] of [['strict-sunday','strictSunday'],['strict-saturday','strictSaturday'],['strict-weekday','strictWeekday'],['no-consecutive-holiday-off','noConsecutiveHolidayOff']]) {
    const option = byId(id);
    option.checked = clerkRecommendations[key]===true;
    option.onchange = () => {
      clerkRecommendations[key] = option.checked;
      markSchedulePending();
    };
  }
  const hoursIndexes = {saturday:5,sunday:6,holiday:7};
  for (const day of clerkDays) {
    const field = byId('clerk-'+day);
    const reduced = reducedClerkHours(businessHours[hoursIndexes[day]] ?? defaultBusinessDay);
    const patterns = [...clerkPatterns.keys()];
    field.replaceChildren(...(reduced ? reducedClerkOptions.map(count => new Option(count,count))
      : [new Option('Automático',''),...patterns.map(pattern => new Option(pattern,pattern))]));
    field.value = reduced ? String(reducedClerkCount(day))
      : patterns.includes(clerkRecommendations[day]) ? clerkRecommendations[day] : '';
    function describe() {
      const pattern = clerkPatterns.get(field.value);
      detail.textContent = reduced ? field.value+(field.value==='1' ? ' balconista no expediente reduzido.' : ' balconistas no expediente reduzido.')
        : !pattern ? 'Selecione uma recomendação para ver a distribuição.'
        : field.value==='1' ? '1 balconista.'
        : [0,2,1].flatMap(i => pattern[i] ? [pattern[i]+' no '+shifts[i]] : []).join(' · ');
    }
    field.onfocus = describe;
    field.onchange = () => {
      clerkRecommendations[reduced ? day+'Reduced' : day] = field.value;
      describe();
      saveTabDraft();
      markSchedulePending();
    };
  }
}
function specialStaffDay(date) {
  const day = cycleDay(date)%7;
  if (day===6) return 'sunday';
  if (holidays.has(isoDate(date))) return 'holiday';
  return day===5 ? 'saturday' : undefined;
}
function exceptionalWeekendEnabled(person,date) {
  if (person.shift!==exceptionalShift || date===undefined) return false;
  const weekday=cycleDay(date)%7;
  return (weekday===5 && person.exceptionalSaturday===true) || (weekday===6 && person.exceptionalSunday===true) || (holidays.has(isoDate(date)) && person.exceptionalHoliday===true);
}
function exceptionalWeekendFixed(person,date) {
  return exceptionalWeekendEnabled(person,date) && !person.shiftOverrides?.[isoDate(date)];
}
function usesExceptionalShift(person,date) {
  return person.shift===exceptionalShift && (!specialStaffDay(date) || exceptionalWeekendFixed(person,date));
}
// For staffing, retain the real exceptional timetable and reserve its opening,
// closing or intermediate position. The scale's existing display rule is unchanged.
function staffingShift(shift,date,role) {
  if (shift!==exceptionalShift) return shift;
  const classified=classifiedShift(shift,date,role);
  if (classified!==exceptionalShift) return classified;
  const interval=workIntervals(shiftDayTiming(shift,date,role));
  const hours=effectiveBusinessHours(cycleDay(date)%7,date);
  if (!hours.closed && interval[0]?.[0]===minutesOfDay(hours.open)) return shifts[0];
  const end=interval.at(-1)?.[1];
  if (!hours.closed && end!==undefined && end%1440===minutesOfDay(hours.close)) return shifts[1];
  return shifts[2];
}
function actualShiftForSlot(person,slot,date,role=person.role) {
  const override=person.shiftOverrides?.[isoDate(date)];
  if (override) return staffingShift(override,date,role)===slot ? override : undefined;
  if (!exceptionalWeekendFixed(person,date)) return slot;
  return staffingShift(exceptionalShift,date,role)===slot ? exceptionalShift : undefined;
}
function clerkRecommendation(date) {
  const weekday = cycleDay(date)%7;
  if (weekday!==5 && allStaffWorkDay(date)) return undefined;
  if (weekday===6 || effectiveBusinessHours(weekday,date).closed) return undefined;
  const key = holidays.has(isoDate(date)) ? 'holiday' : weekday===5 ? 'saturday' :
    staggeredLunchDay(date) ? 'holiday' : undefined;
  const reducedCount = reducedClerkCountForDate(date);
  return reducedCount ? [reducedCount,0,0] : clerkPatterns.get(clerkRecommendations[key]);
}
function clerkFallbackCounts(date) {
  const pattern = clerkRecommendation(date);
  if (!pattern) return null;
  const count = pattern.reduce((sum,n) => sum+n,0);
  if (reducedClerkCountForDate(date) || strictSaturdayCoverage(date)) return [count];
  return [count,...[6,5,4,2,1].filter(n => n<count)];
}
function clerkTargetsForDate(date,count) {
  if (clerkSunday(date)) return sundayClerkTargets(count);
  if (!clerkRecommendation(date)) return counterShiftTargets(count);
  return [...clerkPatterns.values()].find(pattern => pattern.reduce((sum,n) => sum+n,0)===count);
}
function staggeredLunchDay(date) {
  if (date===undefined) return false;
  const hours = effectiveBusinessHours(cycleDay(date)%7,date);
  return !hours.closed && hours.open==='07:00' && hours.close==='16:24';
}
function continuousBusinessDay(date) {
  if (date===undefined || !specialStaffDay(date)) return false;
  const {open,close,closed} = effectiveBusinessHours(cycleDay(date)%7,date);
  if (closed || !open || !close) return false;
  const duration = (minutesOfDay(close)-minutesOfDay(open)+1440)%1440;
  return duration>=360 && duration<=504;
}
function reducedStaffDay(date) {
  return !allStaffWorkDay(date) && continuousBusinessDay(date);
}
function continuousRoleDay(date,role) {
  return staggeredLunchDay(date) || continuousBusinessDay(date) || (role==='Balconista' && continuousClerkDates.has(date));
}
function requiredCashShifts(date,mode) {
  const weekday = cycleDay(date)%7;
  if (sundayOff(mode,weekday) || effectiveBusinessHours(weekday,date).closed) return 0;
  if (staggeredLunchDay(date)) return 1;
  if (allStaffWorkDay(date)) return 0;
  if (!holidays.has(isoDate(date))) return 0;
  return reducedStaffDay(date) ? 1 : 3;
}
function counterShiftTargets(count) {
  return [[0,0,0],[1,1,1],[1,1,0],[1,1,1],[2,2,0]][count];
}
function whatsappShiftTargets(count) {
  return ({4:[2,2,0],5:[2,2,1],6:[3,3,0]})[count];
}
function counterShiftsFit(workers,iso,count = workers.length) {
  const targets = counterShiftTargets(count);
  return Boolean(targets) && pinnedShiftsFit(workers,iso,targets);
}
function pinnedShiftsFit(workers,iso,targets) {
  if (!targets) return true;
  const pinned = [0,0,0];
  for (const person of workers) {
    const date=Date.parse(iso);
    const fixed=person.shiftOverrides?.[iso] ?? (exceptionalWeekendFixed(person,date) ? exceptionalShift : undefined);
    const index = shifts.slice(0,3).indexOf(fixed===exceptionalShift ? staffingShift(fixed,date,roleOnDate(person,iso)) : fixed);
    if (index >= 0 && ++pinned[index] > targets[index]) return false;
  }
  return true;
}
function cashStaffRequirement(date,mode,cashRelief = false) {
  const nominal = requiredCashShifts(date,mode);
  if (!nominal) return null;
  return nominal===1 ? 1 : cashRelief || cycleDay(date)%7<5 ? 2 : nominal;
}
function roleStaffBounds(role,date,mode,size) {
  if (role==='Balconista' && !allStaffWorkDay(date)) {
    const count = reducedClerkCountForDate(date);
    if (count) return {minimum:count,limit:count};
  }
  if (staggeredLunchDay(date) && role==='Caixa') return {minimum:1,limit:1};
  if (staggeredLunchDay(date) && role==='Entregador') return {minimum:1,limit:1};
  if (role==='Balconista' && strictWeekdayCoverage(date)) return {minimum:4,limit:size};
  if (role==='Balconista' && strictSaturdayCoverage(date)) return {minimum:strictSaturdayCount(),limit:strictSaturdayCount()};
  if (role==='Balconista' && clerkSunday(date,mode)) return {minimum:sundayClerkCounts(date).at(-1),limit:sundayClerkCounts(date)[0]};
  const special = requiredCashShifts(date,mode);
  const limitedDay = Boolean(special);
  const max = limitedDay && role==='WhatsApp' ? Math.max(5,size) :
    limitedDay && role==='Balconista' && !clerkRecommendation(date) ? 4 : size;
  const baseMinimum = role==='WhatsApp' ? 4 : 0;
  return {minimum:baseMinimum,limit:max};
}
function enforceRoleCoverage(people,available,groups,dates,role,mode,allowShortage = false) {
  const clerks = people.filter(person => person.role === role);
  const whatsapp = role === 'WhatsApp';
  if (whatsapp && !clerks.length) return;
  const availableForRole = (person,iso) => !onLeave(person,iso) && roleOnDate(person,iso)===role;
  const fixedSupport = iso => people.filter(person => person.role!==role && person.shiftOverrides?.[iso] &&
    availableForRole(person,iso));
  const openDay = ({date,iso}) => !sundayOff(mode,cycleDay(date)) && !holidayClosed(iso) && !allStaffWorkDay(date);
  const target = (date,count) => role==='Balconista' && clerkSunday(date,mode) ? (reducedClerkCountForDate(date) ? undefined : sundayClerkTargets(count))
    : continuousRoleDay(date,role) || (role==='Balconista' && count===1 && clerkRecommendation(date)) ? undefined : whatsapp ? whatsappShiftTargets(count)
    : role==='Balconista' && !allowShortage ? clerkTargetsForDate(date,count) : undefined;
  const specialDays = dates.flatMap(({date,iso}) => {
    // The weekly holiday pass can combine regular rest, holiday rest and actual cash relief.
    if (role==='Balconista' && holidays.has(iso) && staggeredLunchDay(date) &&
        people.some(person => coversRole(person,'Caixa') && person.role!=='Caixa')) return [];
    if (!openDay({date,iso})) return [];
    const special = requiredCashShifts(date,mode);
    const strictSunday = role==='Balconista' && clerkSunday(date,mode);
    if (!whatsapp && !(role==='Balconista' && (strictSunday || special || clerkRecommendation(date)))) return [];
    const bounds = roleStaffBounds(role,date,mode,clerks.length);
    const preferred = strictSunday ? sundayClerkCounts(date) : role==='Balconista' ? clerkFallbackCounts(date) : null;
    const minimum = allowShortage && !strictSunday ? 0 : bounds.minimum;
    return [{date,iso,...bounds,minimum,preferred,
      preferredMinimum:preferred?.[0] ?? (special && whatsapp ? Math.max(minimum,Math.min(clerks.length,5)) : minimum),
      preferredLimit:preferred?.[0] ?? (special && whatsapp ? Math.min(bounds.limit,5) : bounds.limit)}];
  });
  if (whatsapp && !dates.some(({iso}) => people.some(person => person.roleOverrides?.[iso])) && dates.some(({date},i) => cycleDay(date)%7===6 && i+6<dates.length &&
    clerks.length*5 < dates.slice(i,i+7).filter(openDay)
      .reduce((sum,day) => sum+roleStaffBounds(role,day.date,mode,clerks.length).minimum,0))) {
    throw Error('A equipe de WhatsApp não consegue atender à cobertura exigida na semana.');
  }
  const shortVacation = specialDays.find(({iso,minimum}) => clerks.filter(person => availableForRole(person,iso)).length+fixedSupport(iso).length < minimum);
  if (shortVacation) throw new (whatsapp ? Error : CoverageError)('Em '+formatDate(shortVacation.iso)+' são necessários '+shortVacation.minimum+
    (whatsapp ? ' atendentes de WhatsApp' : ' balconistas')+', mas a equipe disponível é menor.');
  const invalid = specialDays.find(({date,iso,limit,preferredLimit,preferredMinimum}) => {
    const workers = [...fixedSupport(iso),...clerks.filter(person => availableForRole(person,iso) && !person.days[cycleDay(date)])];
    return workers.length<preferredMinimum || workers.length>Math.min(limit,preferredLimit) || !pinnedShiftsFit(workers,iso,target(date,workers.length));
  });
  if (!invalid) return;
  const demands = new Map();
  for (const {date,iso,limit,preferred,preferredMinimum,preferredLimit,minimum} of specialDays) {
    const day = cycleDay(date);
    const key = JSON.stringify([day,minimum,limit,preferredMinimum,preferredLimit,
      clerks.map(person => availableForRole(person,iso) ? person.shiftOverrides?.[iso] ?? '' : 'FE'),
      fixedSupport(iso).map(person => person.shiftOverrides[iso])]);
    if (!demands.has(key)) demands.set(key,{date,day,iso,limit,preferred,preferredMinimum,preferredLimit,minimum});
  }
  const requirements = [...demands.values()];
  const groupByPerson = new Map();
  const groupsOff = [];
  for (const group of groups) {
    const members = group.members.filter(person => person.role === role);
    if (!members.length) continue;
    const counts = Array(CYCLE).fill(0);
    groupsOff.push(counts);
    for (const person of members) groupByPerson.set(person,{counts,limit:group.limit});
  }
  const strictSundays = requirements.filter(({date}) => role==='Balconista' && clerkSunday(date,mode));
  const order = [...clerks].sort((a,b) =>
    (strictSundays.length ? shifts.indexOf(a.shift)-shifts.indexOf(b.shift) : 0) ||
    available.get(a).length-available.get(b).length);
  const sundayRests = pattern => strictSundays.reduce((sum,{day}) => sum+Number(pattern[day]),0);
  const scopedDays = new Set(dates.map(day => cycleDay(day.date)));
  const reducedClerkDays = role==='Balconista' ? reducedClerkCycleDays(dates) : new Set();
  const options = order.map(person => {
    const all = [person.days,...available.get(person).filter(pattern => pattern !== person.days)]
      .sort((a,b) => sundayRests(a)-sundayRests(b) || adjacentRestDays(a)-adjacentRestDays(b));
    const patternDays = groupByPerson.has(person) ? [...scopedDays] : requirements.map(({day}) => day);
    const seen = new Set();
    return all.filter(pattern => {
      const key = patternDays.map(day => Number(pattern[day])).join('');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });
  const candidates = requirements.map(({date,day,iso,limit,preferred,preferredMinimum,preferredLimit,minimum}) => ({
    date,day,iso,limit,preferred,preferredMinimum,preferredLimit,minimum,workers:fixedSupport(iso),
    forced:options.map((_,i) => options.slice(i+1).filter((patterns,j) => availableForRole(order[i+1+j],iso) && patterns.every(pattern => !pattern[day])).length),
    availableAfter:order.map((_,i) => order.slice(i+1).filter(person => availableForRole(person,iso)).length)
  }));
  const remainingGroups = order.map((_,index) => new Set(order.slice(index).map(person => groupByPerson.get(person)?.counts)));
  const shortlist = options.map(patterns => {
    const byDemand = new Map();
    for (const pattern of patterns) {
      const key = requirements.map(({day}) => Number(pattern[day])).join('');
      if (!byDemand.has(key)) byDemand.set(key,[]);
      const variants = byDemand.get(key);
      if (variants.length<6) variants.push(pattern);
    }
    return [...byDemand.values()].flat();
  });
  const failed = new Set();
  function place(index,sundayTolerance,patternsByPerson) {
    if (index === order.length) return true;
    const activeGroups = groupsOff.filter(counts => remainingGroups[index].has(counts));
    const state = JSON.stringify([index,activeGroups,candidates.map(({iso,workers}) =>
      [workers.length,shifts.slice(0,3).map(shift => workers.filter(person => person.shiftOverrides?.[iso] === shift).length)]
    )]);
    if (failed.has(state)) return false;
    const person = order[index];
    const group = groupByPerson.get(person);
    for (const pattern of patternsByPerson[index]) {
      if (group && pattern.some((off,day) => off && scopedDays.has(day) && !sundayOff(mode,day) &&
        !reducedClerkDays.has(day) && group.counts[day] >= group.limit)) continue;
      for (const entry of candidates) if (!pattern[entry.day] && availableForRole(person,entry.iso)) entry.workers.push(person);
      const fits = candidates.every(({date,workers,iso,forced,limit,preferred,preferredMinimum,preferredLimit,availableAfter,minimum}) => {
        const tryProfile = preferred && sundayTolerance<preferred.length;
        const first = Math.max(minimum,!preferred ? preferredMinimum-sundayTolerance : 0,workers.length+forced[index]);
        const last = Math.min(limit,!preferred ? preferredLimit+sundayTolerance : limit,workers.length+availableAfter[index]);
        for (let count=first;count<=last;count++) {
          if (tryProfile && !preferred.slice(0,sundayTolerance+1).includes(count)) continue;
          if (pinnedShiftsFit(workers,iso,target(date,count))) return true;
        }
        return false;
      });
      if (fits) {
        if (group) pattern.forEach((off,day) => { if (off && scopedDays.has(day)) group.counts[day]++; });
        if (place(index+1,sundayTolerance,patternsByPerson)) {
          person.days = pattern;
          return true;
        }
        if (group) pattern.forEach((off,day) => { if (off && scopedDays.has(day)) group.counts[day]--; });
      }
      for (const entry of candidates) if (!pattern[entry.day] && availableForRole(person,entry.iso)) entry.workers.pop();
    }
    failed.add(state);
    return false;
  }
  const maxTolerance = Math.max(0,...candidates.map(({limit,minimum,preferred,preferredLimit,preferredMinimum}) =>
    preferred?.length ?? Math.max(limit-preferredLimit,preferredMinimum-minimum)));
  const sundayWork = options.reduce((sum,patterns,index) => sum+Math.max(...patterns.map(pattern =>
    strictSundays.filter(({day,iso}) => !pattern[day] && availableForRole(order[index],iso)).length)),0);
  const tolerances = Array.from({length:maxTolerance+1},(_,index) => index)
    .filter(tolerance => tolerance!==0 || sundayWork>=strictSundays.reduce((sum,{date}) => sum+sundayClerkCounts(date)[0],0));
  // Try the short list at all allowed coverage levels before the full search
  // when scheduled rests have introduced an exception to Sunday rotation.
  const attempts = [shortlist,options].flatMap(patterns => tolerances.map(tolerance => ({patterns,tolerance})));
  for (const {patterns,tolerance} of attempts) {
    if (place(0,tolerance,patterns)) return;
    failed.clear();
  }
  if (whatsapp) throw Error('A cobertura do WhatsApp não cabe nos limites e nas folgas configurados. Confira os turnos definidos a partir de '+formatDate(invalid.iso)+'.');
  throw new CoverageError('A distribuição de '+role+' em '+formatDate(invalid.iso)+' entra em conflito com o limite diário ou com os turnos exigidos. Confira as folgas e os turnos definidos por data.');
}
function holidayRunsInPeriod(dates) {
  if (!dates.length) return [];
  const start = dates[0].iso;
  const end = dates.at(-1).iso;
  const marked = [...holidays].filter(iso => iso<=end).sort();
  const relevant = [...marked.filter(iso => iso<start).slice(-2),...marked.filter(iso => iso>=start)];
  return relevant.slice(2).map((_,index) => relevant.slice(index,index+3).map(iso => {
    const date = Date.parse(iso+'T00:00:00Z');
    return {iso,date,cycle:cycleDay(date),past:iso<start};
  }));
}
// Consecutive holidays with expediente, including a known holiday in the imported history.
function consecutiveOpenHolidayPairs(dates) {
  if (!clerkRecommendations.noConsecutiveHolidayOff || !dates.length) return [];
  const start=dates[0].iso, end=dates.at(-1).iso;
  const marked=[...holidays].filter(iso=>iso<=end && !holidayClosed(iso)).sort();
  const relevant=[...marked.filter(iso=>iso<start).slice(-1),...marked.filter(iso=>iso>=start)];
  return relevant.slice(1).map((_,i)=>relevant.slice(i,i+2).map(iso=>({iso,date:Date.parse(iso+'T00:00:00Z'),past:iso<start})));
}
function requiredHolidayRest(person,day) {
  return day.past ? Boolean(person.history?.[day.iso] && person.history[day.iso]!=='T') :
    scheduledRestOn(person,day.date) || fixedRestOn(person,day.date) || pendingRestOn(person,day.iso) ||
    pharmacistHolidayOff(person,day.iso) || (person.weekendsOff && cycleDay(day.date)%7>=5);
}
function holidayPairApplies(person,pair) {
  // A booked rest on either holiday overrides the automatic holiday rotation.
  // The pharmacist's explicit holiday-off configuration also takes precedence.
  return person.role!==outsourcedDeliveryRole &&
    !(person.role===pharmacistRole && person.holidaysOff) &&
    !pair.some(day=>onLeave(person,day.iso) ||
      (day.past && !person.history?.[day.iso]) ||
      (day.past ? /^F[AO]$/.test(person.history?.[day.iso] ?? '') : scheduledRestOn(person,day.date)));
}
function holidayPairFits(person,pairs,through=Infinity,isOff=day=>offOn(person,day.date)) {
  return pairs.every(pair=>!holidayPairApplies(person,pair) || !pair.every(day=>
    day.date<=through ? (requiredHolidayRest(person,day) || isOff(day)) : requiredHolidayRest(person,day)));
}
function consecutiveHolidayRestConflict(schedule) {
  const pairs=consecutiveOpenHolidayPairs(schedule.dates);
  for (const person of schedule.people) for (const pair of pairs) {
    if (!holidayPairFits(person,[pair])) return {person,day:pair[1],previous:pair[0]};
  }
}
function holidayPairError(conflict) {
  return new CoverageError(conflict.person.name+' ficaria de folga em dois feriados consecutivos ('+
    formatDate(conflict.previous.iso,true)+' e '+formatDate(conflict.day.iso,true)+'). Isso só é permitido se pelo menos um dos feriados for uma folga agendada. Confira as folgas e a cobertura da equipe.');
}
function holidayPatternMatches(person,pattern,runs) {
  return runs.every(run => run.some(({iso,cycle,past}) => {
    if (past) {
      const recorded = person.history?.[iso];
      if (recorded) return recorded !== 'T';
      if (importedRange) return true;
    }
    return holidayClosed(iso) || pharmacistHolidayOff(person,iso) || onLeave(person,iso) || person.markedOff?.has(iso) || pattern[cycle];
  }));
}
class CoverageError extends Error {}
class CashCoverageError extends CoverageError {}
function allowedCashTargets(count,allowTwo) {
  return count === 3 && allowTwo ? [3,2] : [count];
}
function cashReliefEnabled(people) {
  return people.filter(person => person.role === 'Caixa').length === 2 &&
    people.some(person => person.role !== 'Caixa' && coversRole(person,'Caixa'));
}
function reliefPair(a,b,people) {
  return a!==b && ((a.reliefRole===b.role && reliefCoversShift(a,b,people)) ||
    (b.reliefRole===a.role && reliefCoversShift(b,a,people)));
}
function reliefHasFixedCoverageShift(person,people) {
  return person.reliefRole!==counterAndCashRelief &&
    people.filter(other => coversRole(other,person.reliefRole)).length>1;
}
function intermediateCoversCashShift(person,colleague) {
  return coversRole(person,'Caixa') && person.shift===shifts[2] &&
    colleague.role==='Caixa' && (colleague.shift===shifts[0] || colleague.shift===shifts[1]);
}
function preferredCashOpeningRelief(person,colleague) {
  return intermediateCoversCashShift(person,colleague) && colleague.shift===shifts[0];
}
function fixedReliefAssignment(person,colleague,people) {
  return intermediateCoversCashShift(person,colleague) || reliefHasFixedCoverageShift(person,people);
}
function reliefCoversShift(person,colleague,people) {
  return intermediateCoversCashShift(person,colleague) || !reliefHasFixedCoverageShift(person,people) ||
    (shifts.slice(0,3).includes(person.shift) && person.shift === colleague.shift);
}
// On reduced days, a Caixa relief worker belongs to the cashier pool, not the clerk headcount.
function cashReliefOnReducedDay(person,date) {
  return person.role!=='Caixa' && coversRole(person,'Caixa') && Boolean(reducedClerkCountForDate(date));
}
function cashReliefMatches(workers,people,day,target,accept = () => true) {
  const regular = workers.filter(person => roleOnDate(person,day.iso)==='Caixa');
  const backups = workers.filter(person => roleOnDate(person,day.iso)===person.role && person.role !== 'Caixa' && coversRole(person,'Caixa'));
  const missing = people.filter(person => person.role === 'Caixa' && !regular.includes(person));
  if (regular.length>target) return false;
  const matches = new Map();
  function place(index,preferOpening) {
    if (regular.length+matches.size === target) {
      if (preferOpening && ![...matches].some(([person,colleague]) => preferredCashOpeningRelief(person,colleague))) return false;
      const pinned = [...regular,...matches.keys()].map(person => {
        const fixed = matches.has(person) && fixedReliefAssignment(person,matches.get(person),people)
          ? matches.get(person).shift : '';
        const override = person.shiftOverrides?.[day.iso];
        const actual=override ?? (exceptionalWeekendFixed(person,Date.parse(day.iso)) ? exceptionalShift : undefined);
        const slot=actual===exceptionalShift ? staffingShift(actual,Date.parse(day.iso),'Caixa') : actual;
        return fixed && slot && fixed!==slot ? -2 : shifts.indexOf(fixed || slot);
      });
      const used = pinned.filter(shift => shift>=0);
      if (target!==1 && (pinned.includes(-2) || used.some(shift => shift>=target) || new Set(used).size!==used.length)) return false;
      return accept(matches);
    }
    if (index===backups.length || regular.length+matches.size+backups.length-index<target) return false;
    const person = backups[index];
    for (const colleague of missing) {
      if ([...matches.values()].includes(colleague) || !reliefCoversShift(person,colleague,people)) continue;
      matches.set(person,colleague);
      if (place(index+1,preferOpening)) return true;
      matches.delete(person);
    }
    return place(index+1,preferOpening);
  }
  return (missing.some(colleague => backups.some(person => preferredCashOpeningRelief(person,colleague))) &&
    place(0,true)) || place(0,false);
}
function reliefRestConflict(a,b,date,mode,people) {
  const iso = isoDate(date);
  if (cashReliefOnReducedDay(a,date) || cashReliefOnReducedDay(b,date)) return false;
  return reliefPair(a,b,people) && !holidayClosed(iso) && !sundayOff(mode,cycleDay(date)) &&
    !onLeave(a,iso) && !onLeave(b,iso) && offOn(a,date) && offOn(b,date);
}
function checkReliefRest(schedule) {
  for (const day of schedule.dates) {
    for (const person of schedule.people.filter(person => person.reliefRole)) {
      const colleague = schedule.people.find(other => reliefRestConflict(person,other,day.date,schedule.mode,schedule.people));
      if (colleague) throw Error('Em '+formatDate(day.iso)+', '+person.name+' e '+colleague.name+' estão de folga. O folguista e a função que cobre precisam folgar em dias diferentes.');
    }
  }
}
function allocate(people, mode, dates = [], allowTwo = false, allowShortage = false, allowClerkCoverRest = false, allowSmallTeamShortage = false, weeklyClerkRepair = false) {
  const servicesOnly = generalServicesOnly(people);
  const cashRelief = cashReliefEnabled(people);
  const cashBackups = hasCoverageRole(people,'Caixa') && people.some(person => person.role !== 'Caixa' && coversRole(person,'Caixa'));
  const cashPool = cashBackups ? people.filter(person => person.role === 'Caixa' || coversRole(person,'Caixa')) : [];
  const reducedSundayFlex = mode === 'rotate' && reducedSundayHoursEnabled(dates);
  const reducedRestChoices = mode==='rotate' && dates.some(({date})=>reducedSundayRestPair(date-7*DAY,date))
    ? rotatingRestPatterns(schedules(mode,false,false,false,true)) : [];
  const blockedDates = dates.filter(({date}) => allStaffWorkDay(date));
  const choices = rotatingRestPatterns(schedules(mode));
  const flexChoices = mode === 'rotate' && (reducedSundayFlex || cashBackups || people.some(person => person.flexSunday || person.flexThirdSunday || person.role === 'WhatsApp'))
    ? rotatingRestPatterns(schedules(mode,true))
    : [];
  const thirdSundayChoices = mode==='rotate' && CYCLE===extendedCycle
    ? schedules(mode,false,false,true) : [];
  const totalOff = Array(CYCLE).fill(0);
  const groups = servicesOnly ? [] : restrictedGroups(people,allowClerkCoverRest).map(group => cashBackups
    ? group.label==='Caixa' ? {...group,limit:2,members:cashPool}
      : {...group,members:group.members.filter(person => !cashPool.includes(person))}
    : group);
  const holidayRuns = holidayRunsInPeriod(dates);
  const cashCount = people.filter(person => person.role === 'Caixa').length;
  if (allowSmallTeamShortage) for (const group of groups) if (group.label==='Caixa') group.limit=group.members.length;
  const cashSundayException = allowTwo && !cashRelief && mode === 'rotate' && cashCount === 2;
  const extendedCashRelief = cashBackups && mode==='rotate' && cashCount>2;
  const cashSundayPatterns = cashSundayException || extendedCashRelief ? rotatingRestPatterns(schedules(mode,false,true)) : [];
  const cashConflict = holidayRuns.find(run =>
    run.every(day => !day.past) && run.reduce((sum,day) => sum+allowedCashTargets(cashStaffRequirement(day.date,mode,cashRelief) ?? 0,allowTwo || cashRelief).at(-1),0)>2*(cashBackups ? cashPool.length : cashCount)
  );
  if (cashConflict && !allowShortage && hasCoverageRole(people,'Caixa')) {
    throw new CashCoverageError('A cobertura de caixas entre '+formatDate(cashConflict[0].iso)+' e '+formatDate(cashConflict[2].iso)+' exige mais escalações do que o limite de dois feriados seguidos por pessoa permite.');
  }
  const restricted = new Set(groups.flatMap(group => group.members));
  const cost = days => days.reduce((sum,off,d) =>
    sum+(off ? totalOff[d]-Number(preferFirstRest(d%7) && totalOff[d]===0) : 0),0);

  const referenceSundays = new Map(people.map(person => [person,dates.filter(day =>
    day.label==='Dom' && /^(T|F|FA)$/.test(person.referenceDays?.[day.iso] ?? ''))]));
  const sundayChanges = (person,pattern) => referenceSundays.get(person).filter(day =>
    pattern[cycleDay(day.date)] !== (person.referenceDays[day.iso]!=='T')).length;
  const scheduledSundayExceptions = new Set();
  const restTeam = limitedRestTeam(people);
  const generalServicesPatterns = people.some(person => person.role===generalServicesRole)
    ? generalServicesRestPatterns() : [];
  const fixedSundayChoices = people.some(person => person.fixedOffDays?.length)
    ? rotatingRestPatterns(schedules('sunday-off')) : [];
  const fixedWeekdayChoices = people.some(person => person.fixedOffDays?.length && !person.fixedOffDays.includes(6))
    ? rotatingRestPatterns(schedules('rotate',false,true)) : [];
  // When all four Sunday clerk places are explicitly assigned, remaining
  // clerks cannot work in that role. Reserve their rest in the initial draft,
  // rather than searching for a fifth clerk and rejecting it during repair.
  const fullyAssignedClerkSundays = dates.filter(day => {
    if (!strictSundayCoverage() || !clerkSunday(day.date,mode) || reducedClerkCountForDate(day.date)) return false;
    const pinned=people.filter(person=>person.shiftOverrides?.[day.iso] &&
      roleOnDate(person,day.iso)==='Balconista' && !onLeave(person,day.iso));
    return pinned.length===4 && shifts.slice(0,2).every(shift=>pinned.filter(person=>
      classifiedShift(person.shiftOverrides[day.iso],day.date,'Balconista')===shift).length===2);
  });
  const available = new Map(people.map(person => {
    const forcedSundayRests=person.role==='Balconista' && !person.reliefRole
      ? fullyAssignedClerkSundays.filter(day=>!person.shiftOverrides?.[day.iso] && !onLeave(person,day.iso))
      : [];
    const required = [...(person.markedOff ?? [])].flatMap(iso => {
      const date = Date.parse(iso);
      const cycle = cycleDay(date);
      if (scheduledRestException(person,date)) return [];
      if (restTeam.includes(person) && cycle%7!==6 && !allStaffWorkDay(Date.parse(iso))) return [];
      // A booked weekday holiday is an additional holiday rest, not one of
      // the two regular weekly rests. The weekly dated pass applies it.
      const holidayRestHandledByDate=holidays.has(iso) && cycle%7!==6;
      return holidayRestHandledByDate ? [] : [cycle];
    });
    const cashWithoutSundayOff = cashSundayException && person.role === 'Caixa';
    const workingSundayBackup = extendedCashRelief && person.role!=='Caixa' && coversRole(person,'Caixa');
    let options = person.role===generalServicesRole ? generalServicesPatterns
      : person.weekendsOff ? [Array.from({length:CYCLE},(_,day) => day%7>=5)]
      : mode==='rotate' && fixedRestRequiresSundayException(person) ? (person.fixedOffDays.includes(6) ? fixedSundayChoices : fixedWeekdayChoices)
      : cashWithoutSundayOff || workingSundayBackup ? cashSundayPatterns
      : person.flexThirdSunday ? [...choices,...flexChoices,...thirdSundayChoices]
      : reducedSundayFlex || person.flexSunday || person.role === 'WhatsApp' || cashPool.includes(person) ? [...choices,...flexChoices] : choices;
    if (reducedRestChoices.length && !person.weekendsOff && person.role!==generalServicesRole &&
        !fixedRestRequiresSundayException(person)) options=[...options,...reducedRestChoices];
    const assignedDays = dates.filter(day => person.shiftOverrides?.[day.iso] || pendingRestOn(person,day.iso)).map(day => cycleDay(day.date));
    const blockedCycles = new Set(blockedDates.filter(({date}) => !scheduledRestOn(person,date)).map(({date}) => cycleDay(date)));
    const restPairs=weekendRestPairs(person,dates,mode);
    const compatibleWeekendRests=weekendRestDraftCheck(person,dates,restPairs,mode);
    const fitsDates = days => compatibleWeekendRests(days) && required.every(day => days[day]) &&
      forcedSundayRests.every(day=>datedDraftRest(person,days,day.date)) &&
      assignedDays.every(day => !days[day]) &&
      !days.some((off,day) => off && blockedCycles.has(day) && !(person.weekendsOff && day%7>=5)) &&
      days.every((off,day) => !person.fixedOffDays?.includes(day%7) || off) &&
      (!person.personalNoOffDays?.length || dates.every(({date,iso}) =>
        holidayClosed(iso) || onLeave(person,iso) || !personalRestBlocked(person,date) || !days[cycleDay(date)]));
    let candidates = options.filter(fitsDates);
    if (!candidates.length && !person.weekendsOff &&
        (mode==='sunday-off' || person.role===generalServicesRole)) {
      candidates=mixedSundayOffPatterns().filter(fitsDates);
    }
    if (!candidates.length && mode==='rotate' && person.role!==generalServicesRole && !person.weekendsOff && !cashWithoutSundayOff && !workingSundayBackup) {
      candidates = scheduledSundayRestPatterns(person,options,dates).filter(fitsDates);
      if (candidates.length) scheduledSundayExceptions.add(person);
    }
    // Some fixed weekdays (e.g. Monday) cannot coexist with alternating Sundays
    // and the six-consecutive-work-day limit. Prefer Sunday rest when possible.
    if (!candidates.length && mode==='rotate' && person.fixedOffDays?.length &&
        !fixedRestRequiresSundayException(person) && !person.weekendsOff && person.role!==generalServicesRole) {
      candidates = [...fixedSundayChoices,...fixedWeekdayChoices].filter(fitsDates);
    }
    if (!candidates.length && person.fixedOffDays?.length) {
      throw Error('Não foi possível encaixar as folgas fixas de '+person.name+' ('+person.fixedOffDays.map(day => weekdayNames[day]).join(', ')+') nas duas folgas regulares. Confira os dias bloqueados, folgas agendadas e turnos definidos.');
    }
    if (!candidates.length && dates.some(day => pendingRestOn(person,day.iso))) {
      throw Error('Não foi possível reservar a folga pendente de '+person.name+' além das duas folgas regulares. Confira os dias disponíveis.');
    }
    if (!candidates.length && assignedDays.length) {
      throw Error('Não foi possível encaixar os turnos definidos por data de '+person.name+' no rodízio. Confira as folgas agendadas e os dias de trabalho definidos.');
    }
    if (!candidates.length) throw Error('Não há um ciclo de folgas para '+person.name+' com as folgas agendadas e os dias disponíveis. Confira também a opção “Não folga nos dias”.');
    const first = dates[0]?.date;
    const compatible = first !== undefined && Object.keys(person.history ?? {}).length
      ? candidates.filter(days => continuesHistory(person,days,first,person.weekendsOff || person.role===generalServicesRole ? 'sunday-off' : mode,cashWithoutSundayOff || workingSundayBackup || fixedRestOverridesSunday(person,days),cashPool.includes(person),reducedSundayFlex)) : candidates;
    if (!compatible.length) throw Error('As regras atuais de '+person.name+' não permitem continuar a sequência do CSV. Confira o rodízio e as folgas agendadas.');
    const withHolidayBreak = compatible.filter(days => holidayPatternMatches(person,days,holidayRuns));
    if (!withHolidayBreak.length) throw Error('As configurações de '+person.name+' impedem limitar a dois feriados trabalhados seguidos.');
    return [person,withHolidayBreak];
  }));

  for (const group of groups) {
    const {label,members,limit}=group;
    if (members.length) reportGenerationStage('Distribuindo folgas: '+label);
    const datedClerks=Boolean(group.shift && limit===2 && dates.length &&
      (people.some(person=>person.role==='Balconista' && dates.some(day=>person.shiftOverrides?.[day.iso])) ||
        members.some(person=>person.fixedOffDays?.length && person.markedOff?.size)));
    const order = [...members].sort((a,b) => {
      const reliefFirst = cashBackups && label === 'Caixa' ? Number(a.role==='Caixa')-Number(b.role==='Caixa') : 0;
      return reliefFirst || Number(scheduledSundayExceptions.has(b))-Number(scheduledSundayExceptions.has(a)) ||
        available.get(a).length-available.get(b).length;
    });
    let rebuildCashWeekdays = false;
    const cashRules = label === 'Caixa' && !allowSmallTeamShortage ? dates.flatMap(({date,iso}) => {
      // These holiday dates use the weekday block on other dates, so resolve their
      // cash coverage with holiday-specific rest during the weekly pass.
      if (holidays.has(iso) && blockedOffDays.has(cycleDay(date)%7)) return [];
      const count = cashStaffRequirement(date,mode,cashRelief);
      if (allowShortage && count!==1) return [];
      return count !== null || members.some(person => person.shiftOverrides?.[iso])
        ? [{day:cycleDay(date),iso,count}] : [];
    }) : [];
    const short = cashRules.find(rule => rule.count !== null && allowedCashTargets(rule.count,allowTwo).at(-1) > members.filter(person => !onLeave(person,rule.iso)).length);
    if (short) throw new CashCoverageError('Em '+formatDate(short.iso)+', são necessários '+allowedCashTargets(short.count,allowTwo).at(-1)+' caixas, mas há '+members.filter(person => !onLeave(person,short.iso)).length+' disponíveis após descontar férias e atestados.');
    const hasPinnedCash = (cashBackups && label === 'Caixa') || cashRules.some(({iso}) => members.some(person => person.shiftOverrides?.[iso] || onLeave(person,iso)));
    let allowReducedCoverage = false;
    function cashCoveragePossible(index,complete) {
      return (rebuildCashWeekdays ? cashRules.filter(({day}) => day%7===6) : cashRules).every(({day,iso,count}) => {
        const remaining = order.slice(index).filter(person => !onLeave(person,iso)).length;
        if (count === null) {
          const working = order.slice(0,index).filter(person => !person.days[day] && !onLeave(person,iso));
          const total = working.length;
          for (let n=total;n<=total+remaining;n++) {
            if (n<2 || n>4 || counterShiftsFit(working,iso,n)) return true;
          }
          return false;
        }
        if (cashBackups && label === 'Caixa') {
          const selected = order.slice(0,index).filter(person => !person.days[day] && !onLeave(person,iso));
          return allowedCashTargets(count,allowReducedCoverage).some(target =>
            complete ? cashReliefMatches(selected,people,{iso},target)
              : selected.filter(person => roleOnDate(person,iso)==='Caixa').length<=target && selected.length+remaining>=target
          );
        }
        let workers = 0;
        const pinned = new Set();
        for (let i=0;i<index;i++) {
          if (roleOnDate(order[i],iso)!=='Caixa' || order[i].days[day] || onLeave(order[i],iso)) continue;
          workers++;
          const shift = order[i].shiftOverrides?.[iso];
          if (!shift) continue;
          const position = shifts.indexOf(shift);
          if (count!==1 && (position<0 || position>=count || pinned.has(shift))) return false;
          if (count!==1) pinned.add(shift);
        }
        return allowedCashTargets(count,allowReducedCoverage).some(target =>
          [...pinned].every(shift => shifts.indexOf(shift) < target) &&
          workers <= target && (complete ? workers === target : workers + remaining >= target)
        );
      });
    }
    // Score once per pattern instead of recalculating each score on every sort comparison.
    const options = order.map(person => available.get(person).map(pattern => ({
      pattern,score:[sundayChanges(person,pattern),
        mode==='rotate' ? (cashBackups && label==='Caixa' ? 1 : -1)*Number(alternatesSundays(pattern)) : 0,
        adjacentRestDays(pattern),repeatedRestDays(pattern),cost(pattern)]
    })).sort((a,b) => a.score[0]-b.score[0] || a.score[1]-b.score[1] ||
      a.score[2]-b.score[2] || a.score[3]-b.score[3] || a.score[4]-b.score[4])
      .map(entry => entry.pattern));
    const used = Array(datedClerks ? dates.length : CYCLE).fill(0);
    const actualMask=(person,pattern)=>datedClerks ? dates.map(day=>datedDraftRest(person,pattern,day.date)) : pattern;
    const dateCapacities=datedClerks ? dates.map(day=>reducedClerkCountForDate(day.date)
      ? members.length : groupRestCapacity(group,people,day.date)) : [];
    const slotCapacity=(index,capacity)=>datedClerks ? dateCapacities[index] : capacity;
    // The repeating pattern can include days outside the requested schedule.
    const cashDays = label==='Caixa' && dates.length
      ? new Set(dates.filter(({date}) => cashRestLimitApplies(date)).map(({date}) => cycleDay(date))) : null;
    const inScope = day => datedClerks
      ? !sundayOff(mode,cycleDay(dates[day].date)) && !holidayClosed(dates[day].iso)
      : (!rebuildCashWeekdays || day%7===6) &&
        (!cashDays || cashDays.has(day)) && !sundayOff(mode,day);
    if (cashDays || datedClerks) {
      const relevantDays = cashDays ? [...new Set([...cashDays,...cashRules.map(({day}) => day)])] : null;
      for (const [index,patterns] of options.entries()) {
        const seen = new Set();
        options[index] = patterns.filter(pattern => {
          const key = (datedClerks ? actualMask(order[index],pattern) :
            relevantDays.map(day=>pattern[day])).map(Number).join('');
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      }
    }
    const masks=options.map((patterns,index)=>patterns.map(pattern=>actualMask(order[index],pattern)));
    const sundays = datedClerks ? dates.flatMap((day,index)=>day.label==='Dom' && inScope(index)?[index]:[])
      : Array.from({length:CYCLE/7},(_,week) => 6+7*week).filter(day => !cashDays || cashDays.has(day));
    const minimumSundays = masks.map(days => Math.min(...days.map(pattern => sundays.filter(d => pattern[d]).length)));
    const remaining = minimumSundays.map((_,i) => minimumSundays.slice(i).reduce((sum,count) => sum+count,0));
    function place(index,capacity,failed) {
      if (index===order.length) return true;
      const pinnedState = hasPinnedCash ? order.slice(0,index).map(person => person.days.map(Number).join('')).join('/') : '';
      const state = index+':'+used.join('')+':'+pinnedState;
      if (failed.has(state)) return false;
      for (const [patternIndex,days] of options[index].entries()) {
        const mask=masks[index][patternIndex];
        if (mask.some((off,d) => off && inScope(d) && used[d] >= slotCapacity(d,capacity))) continue;
        if (order.slice(0,index).some(other => (
          reliefPair(order[index],other,people) ||
          (!allowSmallTeamShortage && order[index].role==='Caixa' && other.role==='Caixa')
        ) && mask.some((off,d) => off && inScope(d) && actualMask(other,other.days)[d]))) continue;
        mask.forEach((off,d) => { if (off) used[d]++; });
        order[index].days = days;
        const room = mode !== 'rotate' || index+1 === order.length ||
          sundays.reduce((sum,d) => sum+slotCapacity(d,capacity)-used[d],0) >= remaining[index+1];
        const coveredPairs = cashBackups && label === 'Caixa' ? order.slice(index+1).every((person,i) => {
          const peers = order.slice(0,index+1).filter(other => reliefPair(person,other,people));
          return !peers.length || options[index+1+i].some(pattern =>
            !pattern.some((off,d) => off && inScope(d) && peers.some(other => other.days[d]))
          );
        }) : true;
        if (room && coveredPairs && cashCoveragePossible(index+1,index+1===order.length) && place(index+1,capacity,failed)) return true;
        mask.forEach((off,d) => { if (off) used[d]--; });
      }
      failed.add(state);
      return false;
    }
    const sundayDemand = remaining[0] ?? 0;
    const demand = mode === 'rotate' ? sundayDemand : members.length;
    const slots = mode==='rotate' ? sundays.length : 6;
    if (demand > (datedClerks && mode==='rotate' ? sundays.reduce((sum,d)=>sum+slotCapacity(d,limit),0) : slots*limit)) {
      if (cashDays && mode==='rotate') {
        throw Error('O rodízio dos caixas precisa de '+demand+' folgas de domingo, mas há '+(slots*limit)+' vagas nos domingos com expediente do período. Confira a opção “Até 2 domingos seguidos” ou “Até 3 domingos seguidos” e as folgas agendadas.');
      }
      if (mode === 'rotate') {
        const maxPeople = (CYCLE===extendedCycle ? 4 : 3)*limit;
        const description = label+' tem '+members.length+' pessoas e precisa de pelo menos '+demand+' folgas no ciclo de domingos. Com limite de '+limit+' por domingo, há '+(slots*limit)+' vagas.';
        if (members.length > maxPeople) {
          const excess = members.length-maxPeople;
          const action = label === 'Caixa'
            ? ' Revise o número de caixas ou o limite de folgas simultâneas.'
            : ' Redistribua pelo menos '+excess+' '+(excess === 1 ? 'pessoa' : 'pessoas')+' para outro turno com vaga.';
          throw Error(description+' Nesse grupo cabem até '+maxPeople+' pessoas no rodízio, com as opções de rodízio disponíveis.'+action);
        }
        throw Error(description+' Confira se “Até 2 domingos seguidos” ou “Até 3 domingos seguidos” está marcada para quem puder usar a exceção e revise as folgas agendadas.');
      }
      throw Error(label+' tem '+members.length+' pessoas. Há '+slots*limit+' vagas para a segunda folga do grupo, de segunda a sábado.');
    }
    const singleCapacityFits = !cashDays || Array.from({length:CYCLE/7},(_,week) => 6+week*7).every(sunday => {
      const days = Array.from({length:7},(_,offset) => (sunday+offset)%CYCLE)
        .filter(day => cashDays.has(day) && !sundayOff(mode,day));
      return options.reduce((sum,patterns) => sum+Math.min(...patterns.map(pattern =>
        days.filter(day => pattern[day]).length)),0)<=days.length;
    });
    const tryCoverage = () => (!datedClerks && demand <= slots && (singleCapacityFits || rebuildCashWeekdays) && place(0,1,new Set())) ||
      (limit > 1 && place(0,limit,new Set()));
    let covered = tryCoverage();
    if (!covered && allowTwo && cashRules.some(rule => rule.count === 3)) {
      allowReducedCoverage = true;
      covered = tryCoverage();
    }
    if (!covered && cashDays && mode==='rotate' && !cashBackups) {
      rebuildCashWeekdays = true;
      covered = tryCoverage();
      if (covered) for (const person of members) person.rebuildCashWeekdays = true;
    }
    if (!covered) {
      if (cashRules.length) {
        if (allowTwo) {
          throw new CashCoverageError('A cobertura de caixas não é possível com as folgas e turnos definidos, mesmo permitindo dois caixas por dia. Confira o rodízio, as folgas agendadas, as férias e os turnos definidos por data.');
        }
        throw new CashCoverageError('A cobertura de caixas não é possível com as folgas e turnos definidos. '+'Confira a cobertura nos feriados com expediente.'+(holidayRuns.length ? ' O limite de dois feriados trabalhados seguidos também se aplica.' : ''));
      }
      if (label==='Caixa') {
        throw Error('As folgas e o rodízio definidos para os caixas não permitem respeitar o limite de uma folga por dia no período escolhido. Confira as folgas agendadas, os dias bloqueados para folga e a opção “Até 2 domingos seguidos” ou “Até 3 domingos seguidos”.');
      }
      throw Error('Não foi possível distribuir as folgas para '+label+' com '+members.length+' pessoas. Confira as folgas agendadas e o limite diário de '+limit+'.');
    }
    if (datedClerks) {
      // Keep the date-aware draft intact; the weekly pass applies booked rests.
      for (const person of members) {
        person.datedClerkDraft=true;
        person.days.forEach((off,d)=>totalOff[d]+=Number(off));
      }
    } else used.forEach((off,d) => totalOff[d] += Number(off));
  }
  for (const person of people) {
    if (restricted.has(person)) continue;
    const candidates = available.get(person);
    const regular = mode === 'rotate' ? candidates.filter(alternatesSundays) : candidates;
    person.days = (regular.length ? regular : candidates).reduce((best,days) =>
      ((person.role===generalServicesRole ? servicesRotationCost(days)-servicesRotationCost(best) : 0) || sundayChanges(person,days)-sundayChanges(person,best) || adjacentRestDays(days)-adjacentRestDays(best) || repeatedRestDays(days)-repeatedRestDays(best) || cost(days)-cost(best))<0 ? days : best);
    person.days.forEach((off,d) => totalOff[d] += Number(off));
  }
  for (const person of people.filter(person => person.reliefRole && !cashPool.includes(person))) {
    const peers = people.filter(other => reliefPair(person,other,people));
    const fit = available.get(person).filter(pattern => !pattern.some((off,d) =>
      off && !sundayOff(mode,d) && peers.some(other => other.days[d])
    ));
    if (!fit.length) throw Error('As folgas de '+person.name+' coincidem com as da função que cobre. Revise as folgas agendadas e o rodízio.');
    if (!fit.includes(person.days)) person.days = fit[0];
    available.set(person,[person.days]);
    for (const peer of peers) available.set(peer,[peer.days]);
  }
  for (const person of cashPool) available.set(person,[person.days]);
  const balancedOptions = new Map(people.map(person => [
    person,person.datedClerkDraft || person.rebuildCashWeekdays || (person.role === 'Caixa' && dates.some(({date,iso}) => requiredCashShifts(date,mode) || people.some(other => other.role === 'Caixa' && other.shiftOverrides?.[iso])))
      ? [person.days]
      : mode === 'rotate' && person.role !== 'WhatsApp' && alternatesSundays(person.days)
        ? available.get(person).filter(alternatesSundays)
        : available.get(person)
  ]));
  reportGenerationStage("Equilibrando folgas");
  balanceDaysOff(people,balancedOptions,groups,dates,mode);
  // Weekly repair evaluates the actual balcony count after assigning cashier relief.
  if (!(mode==='rotate' && (clerkRecommendations.sunday==='2-2' || reducedRestChoices.length) &&
      people.some(person => person.role==='Balconista' && coversRole(person,'Caixa')))) {
    if (!allowSmallTeamShortage && !servicesOnly && !weeklyClerkRepair && people.some(person=>person.role==='Balconista')) {
      reportGenerationStage("Verificando cobertura de balconistas");
      enforceRoleCoverage(people,available,restrictedGroups(people,allowClerkCoverRest),dates,'Balconista',mode,allowShortage);
    }
  }
  if (people.some(person=>person.role==='WhatsApp')) {
    reportGenerationStage("Verificando cobertura de WhatsApp");
    enforceRoleCoverage(people,available,groups,dates,'WhatsApp',mode);
  }
  return people;
}
function updateRule() {
  byId('rule').textContent = byId('mode').value === 'rotate'
    ? 'Cinco dias de trabalho e duas folgas por semana (dom–sáb). O gerador prioriza folgas separadas por dias de trabalho, respeitando o limite de cinco dias seguidos de trabalho. Com quatro ou mais balconistas no mesmo turno, até dois podem folgar por dia, respeitando a cobertura. Em dias configurados com horário reduzido, o limite de folgas simultâneas por turno é desconsiderado. Não é permitido folgar dois sábados seguidos nem dois domingos seguidos, salvo quando pelo menos um dos dias é uma folga agendada ou fixa na configuração individual. As opções individuais permitem trabalhar até dois ou três domingos seguidos quando necessário. Em dois domingos consecutivos com expediente reduzido, também é permitido folgar nos dois; as demais regras de descanso continuam válidas. No WhatsApp, essa exceção pode ser usada para manter a cobertura mínima.'
    : 'Toda a equipe folga aos domingos, inclusive quando for feriado. Cada pessoa tem mais uma folga entre segunda e sábado. Não é permitido folgar dois sábados seguidos, salvo quando pelo menos um deles é uma folga agendada ou fixa na configuração individual.';
}
function holidaysInRange(start,end) {
  return [...holidays].filter(date => date >= start && date <= end).sort();
}
const cearaCities = new Map([
  ["2300101","Abaiara"],
  ["2300150","Acarape"],
  ["2300200","Acaraú"],
  ["2300309","Acopiara"],
  ["2300408","Aiuaba"],
  ["2300507","Alcântaras"],
  ["2300606","Altaneira"],
  ["2300705","Alto Santo"],
  ["2300754","Amontada"],
  ["2300804","Antonina do Norte"],
  ["2300903","Apuiarés"],
  ["2301000","Aquiraz"],
  ["2301109","Aracati"],
  ["2301208","Aracoiaba"],
  ["2301257","Ararendá"],
  ["2301307","Araripe"],
  ["2301406","Aratuba"],
  ["2301505","Arneiroz"],
  ["2301604","Assaré"],
  ["2301703","Aurora"],
  ["2301802","Baixio"],
  ["2301851","Banabuiú"],
  ["2301901","Barbalha"],
  ["2301950","Barreira"],
  ["2302008","Barro"],
  ["2302057","Barroquinha"],
  ["2302107","Baturité"],
  ["2302206","Beberibe"],
  ["2302305","Bela Cruz"],
  ["2302404","Boa Viagem"],
  ["2302503","Brejo Santo"],
  ["2302602","Camocim"],
  ["2302701","Campos Sales"],
  ["2302800","Canindé"],
  ["2302909","Capistrano"],
  ["2303006","Caridade"],
  ["2303105","Cariré"],
  ["2303204","Caririaçu"],
  ["2303303","Cariús"],
  ["2303402","Carnaubal"],
  ["2303501","Cascavel"],
  ["2303600","Catarina"],
  ["2303659","Catunda"],
  ["2303709","Caucaia"],
  ["2303808","Cedro"],
  ["2303907","Chaval"],
  ["2303931","Choró"],
  ["2303956","Chorozinho"],
  ["2304004","Coreaú"],
  ["2304103","Crateús"],
  ["2304202","Crato"],
  ["2304236","Croatá"],
  ["2304251","Cruz"],
  ["2304269","Deputado Irapuan Pinheiro"],
  ["2304277","Ereré"],
  ["2304285","Eusébio"],
  ["2304301","Farias Brito"],
  ["2304350","Forquilha"],
  ["2304400","Fortaleza"],
  ["2304459","Fortim"],
  ["2304509","Frecheirinha"],
  ["2304608","General Sampaio"],
  ["2304657","Graça"],
  ["2304707","Granja"],
  ["2304806","Granjeiro"],
  ["2304905","Groaíras"],
  ["2304954","Guaiúba"],
  ["2305001","Guaraciaba do Norte"],
  ["2305100","Guaramiranga"],
  ["2305209","Hidrolândia"],
  ["2305233","Horizonte"],
  ["2305266","Ibaretama"],
  ["2305308","Ibiapina"],
  ["2305332","Ibicuitinga"],
  ["2305357","Icapuí"],
  ["2305407","Icó"],
  ["2305506","Iguatu"],
  ["2305605","Independência"],
  ["2305654","Ipaporanga"],
  ["2305704","Ipaumirim"],
  ["2305803","Ipu"],
  ["2305902","Ipueiras"],
  ["2306009","Iracema"],
  ["2306108","Irauçuba"],
  ["2306207","Itaiçaba"],
  ["2306256","Itaitinga"],
  ["2306306","Itapajé"],
  ["2306405","Itapipoca"],
  ["2306504","Itapiúna"],
  ["2306553","Itarema"],
  ["2306603","Itatira"],
  ["2306702","Jaguaretama"],
  ["2306801","Jaguaribara"],
  ["2306900","Jaguaribe"],
  ["2307007","Jaguaruana"],
  ["2307106","Jardim"],
  ["2307205","Jati"],
  ["2307254","Jijoca de Jericoacoara"],
  ["2307304","Juazeiro do Norte"],
  ["2307403","Jucás"],
  ["2307502","Lavras da Mangabeira"],
  ["2307601","Limoeiro do Norte"],
  ["2307635","Madalena"],
  ["2307650","Maracanaú"],
  ["2307700","Maranguape"],
  ["2307809","Marco"],
  ["2307908","Martinópole"],
  ["2308005","Massapê"],
  ["2308104","Mauriti"],
  ["2308203","Meruoca"],
  ["2308302","Milagres"],
  ["2308351","Milhã"],
  ["2308377","Miraíma"],
  ["2308401","Missão Velha"],
  ["2308500","Mombaça"],
  ["2308609","Monsenhor Tabosa"],
  ["2308708","Morada Nova"],
  ["2308807","Moraújo"],
  ["2308906","Morrinhos"],
  ["2309003","Mucambo"],
  ["2309102","Mulungu"],
  ["2309201","Nova Olinda"],
  ["2309300","Nova Russas"],
  ["2309409","Novo Oriente"],
  ["2309458","Ocara"],
  ["2309508","Orós"],
  ["2309607","Pacajus"],
  ["2309706","Pacatuba"],
  ["2309805","Pacoti"],
  ["2309904","Pacujá"],
  ["2310001","Palhano"],
  ["2310100","Palmácia"],
  ["2310209","Paracuru"],
  ["2310258","Paraipaba"],
  ["2310308","Parambu"],
  ["2310407","Paramoti"],
  ["2310506","Pedra Branca"],
  ["2310605","Penaforte"],
  ["2310704","Pentecoste"],
  ["2310803","Pereiro"],
  ["2310852","Pindoretama"],
  ["2310902","Piquet Carneiro"],
  ["2310951","Pires Ferreira"],
  ["2311009","Poranga"],
  ["2311108","Porteiras"],
  ["2311207","Potengi"],
  ["2311231","Potiretama"],
  ["2311264","Quiterianópolis"],
  ["2311306","Quixadá"],
  ["2311355","Quixelô"],
  ["2311405","Quixeramobim"],
  ["2311504","Quixeré"],
  ["2311603","Redenção"],
  ["2311702","Reriutaba"],
  ["2311801","Russas"],
  ["2311900","Saboeiro"],
  ["2311959","Salitre"],
  ["2312007","Santana do Acaraú"],
  ["2312106","Santana do Cariri"],
  ["2312205","Santa Quitéria"],
  ["2312304","São Benedito"],
  ["2312403","São Gonçalo do Amarante"],
  ["2312502","São João do Jaguaribe"],
  ["2312601","São Luís do Curu"],
  ["2312700","Senador Pompeu"],
  ["2312809","Senador Sá"],
  ["2312908","Sobral"],
  ["2313005","Solonópole"],
  ["2313104","Tabuleiro do Norte"],
  ["2313203","Tamboril"],
  ["2313252","Tarrafas"],
  ["2313302","Tauá"],
  ["2313351","Tejuçuoca"],
  ["2313401","Tianguá"],
  ["2313500","Trairi"],
  ["2313559","Tururu"],
  ["2313609","Ubajara"],
  ["2313708","Umari"],
  ["2313757","Umirim"],
  ["2313807","Uruburetama"],
  ["2313906","Uruoca"],
  ["2313955","Varjota"],
  ["2314003","Várzea Alegre"],
  ["2314102","Viçosa do Ceará"]
]);
const fixedHolidaySuggestions = [
  ['01-01','Confraternização Universal','Nacional'],
  ['03-25','Data Magna do Ceará','Estadual'],
  ['04-21','Tiradentes','Nacional'],
  ['05-01','Dia do Trabalhador','Nacional'],
  ['09-07','Independência do Brasil','Nacional'],
  ['10-12','Nossa Senhora Aparecida','Nacional'],
  ['11-02','Finados','Nacional'],
  ['11-15','Proclamação da República','Nacional'],
  ['11-20','Dia da Consciência Negra','Nacional'],
  ['12-25','Natal','Nacional']
];
function goodFriday(year) {
  // Gregorian Easter computus, then move back two days.
  const golden = year%19;
  const century = Math.floor(year/100);
  const yearInCentury = year%100;
  const correction = Math.floor((century+8)/25);
  const moon = (19*golden+century-Math.floor(century/4)-Math.floor((century-correction+1)/3)+15)%30;
  const weekday = (32+2*(century%4)+2*Math.floor(yearInCentury/4)-moon-yearInCentury%4)%7;
  const adjustment = Math.floor((golden+11*moon+22*weekday)/451);
  const easter = moon+weekday-7*adjustment+114;
  return isoDate(Date.UTC(year,Math.floor(easter/31)-1,easter%31+1)-2*DAY);
}
const municipalHolidays = {
  '2303709':[['03-19','São José'],['08-15','Nossa Senhora dos Prazeres'],['10-15','Dia do Município de Caucaia'],['12-08','Nossa Senhora da Imaculada Conceição']],
  '2304103':[['07-06','Aniversário de Crateús']],
  '2304400':[['03-19','Dia de São José'],['08-15','Nossa Senhora da Assunção']],
  '2305605':[['12-04','Aniversário de Independência']],
  '2306405':[['01-20','Feriado municipal'],['08-31','Aniversário de Itapipoca'],['09-24','Feriado municipal']],
  '2312205':[['05-22','Dia de Santa Quitéria'],['08-27','Aniversário de Santa Quitéria'],['10-04','Homenagem ao Monsenhor Luis Ximenes de Aragão Freire']],
  '2312908':[['07-05','Dia do Município de Sobral'],['12-08','Nossa Senhora da Conceição']],
  '2313203':[['01-22','Emancipação Política de Tamboril']],
  '2313302':[['05-03','Aniversário de Tauá']]
};
const citiesWithCorpusChristi = new Set(['2303709','2304400','2312908']);
const importedHolidaySuggestions = stored?.importedHolidaySuggestions ?? {};
function holidaySuggestions(start,end,cityCode) {
  if (!start || !end || start>end) return [];
  const suggestions = new Map();
  function add(date,name,scope) {
    if (date>=start && date<=end && !holidays.has(date)) suggestions.set(date,{date,name,scope});
  }
  for (let year=Math.max(2026,Number(start.slice(0,4)));year<=Number(end.slice(0,4));year++) {
    for (const [monthDay,name,scope] of fixedHolidaySuggestions) add(year+'-'+monthDay,name,scope);
    for (const [monthDay,name] of municipalHolidays[cityCode] ?? []) add(year+'-'+monthDay,name,'Municipal');
    const friday = goodFriday(year);
    add(friday,'Sexta-feira Santa','Nacional');
    if (citiesWithCorpusChristi.has(cityCode)) {
      add(isoDate(Date.parse(friday)+62*DAY),'Corpus Christi','Municipal');
    }
    if (cityCode==='2305605' && year<=2028) {
      add(year+'-07-26','Feriado municipal','Municipal');
    }
  }
  for (const {date,name,scope} of importedHolidaySuggestions[cityCode] ?? []) {
    if (!suggestions.has(date)) add(date,name,scope);
  }
  return [...suggestions.values()].sort((a,b) => a.date.localeCompare(b.date));
}
function normalizeCitySearch(value) {
  return value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').trim();
}
function setupScheduleCity() {
  const selected = byId('schedule-city');
  const search = byId('schedule-city-search');
  const list = byId('schedule-city-options');
  const searchStatus = byId('schedule-city-search-status');
  const savedCity = stored?.cityCode ?? defaultParameters?.cityCode;
  selected.value = cearaCities.has(savedCity) ? savedCity : '2305605';
  search.value = cearaCities.get(selected.value);
  const cities = [...cearaCities].map(([code,name]) => ({code,name,normalized:normalizeCitySearch(name)}));
  let results = [];
  let active = -1;
  function closeOptions() {
    list.hidden = true;
    active = -1;
    search.setAttribute('aria-expanded','false');
    search.removeAttribute('aria-activedescendant');
    searchStatus.textContent = '';
  }
  function choose(city) {
    selected.value = city.code;
    search.value = city.name;
    closeOptions();
    saveTabDraft();
    updateHolidayList();
  }
  function highlight(index) {
    list.children[active]?.setAttribute('aria-selected','false');
    active = index;
    const option = list.children[active];
    option.setAttribute('aria-selected','true');
    search.setAttribute('aria-activedescendant',option.id);
    option.scrollIntoView({block:'nearest'});
  }
  function showOptions(query) {
    results = cities.filter(city => city.normalized.includes(query));
    active = -1;
    search.removeAttribute('aria-activedescendant');
    list.replaceChildren(...results.map(city => {
      const option = document.createElement('li');
      option.id = 'schedule-city-option-'+city.code;
      option.setAttribute('role','option');
      option.setAttribute('aria-selected','false');
      option.textContent = city.name;
      option.onmousedown = event => event.preventDefault();
      option.onclick = () => choose(city);
      return option;
    }));
    list.hidden = !results.length;
    search.setAttribute('aria-expanded',String(!list.hidden));
    searchStatus.textContent = query && !results.length ? 'Nenhuma cidade encontrada.' : '';
  }
  search.onfocus = () => {
    search.select();
    showOptions('');
  };
  search.onclick = () => {
    if (list.hidden && search.value===cearaCities.get(selected.value)) {
      search.select();
      showOptions('');
    }
  };
  search.oninput = () => showOptions(normalizeCitySearch(search.value));
  search.onblur = () => {
    search.value = cearaCities.get(selected.value);
    closeOptions();
  };
  search.onkeydown = event => {
    if (event.key==='Escape') {
      event.preventDefault();
      search.value = cearaCities.get(selected.value);
      closeOptions();
      return;
    }
    if (event.key==='ArrowDown' || event.key==='ArrowUp') {
      if (list.hidden) showOptions(search.value===cearaCities.get(selected.value) ? '' : normalizeCitySearch(search.value));
      if (!results.length) return;
      event.preventDefault();
      const next = event.key==='ArrowDown' ? Math.min(active+1,results.length-1)
        : active<0 ? results.length-1 : Math.max(0,active-1);
      highlight(next);
      return;
    }
    if (event.key==='Enter' && !list.hidden) {
      event.preventDefault();
      const exact = results.find(city => city.normalized===normalizeCitySearch(search.value));
      const city = results[active] ?? exact ?? (results.length===1 ? results[0] : undefined);
      if (city) choose(city);
    }
  };
}
function updateHolidaySuggestions(start,end) {
  const city = byId('schedule-city').value;
  const suggestions = holidaySuggestions(start,end,city);
  byId('holiday-suggestions-title').textContent = 'Feriados sugeridos · '+cearaCities.get(city)+' (CE)';
  const validPeriod = Boolean(start && end && start<=end);
  byId('holiday-suggestions-status').textContent = validPeriod
    ? 'Adicione as datas desejadas e marque se haverá expediente.'
    : 'Selecione o período da escala.';
  const links = [];
  if (start && end && start<=end) {
    for (let year=Number(start.slice(0,4));year<=Number(end.slice(0,4));year++) {
      const link = document.createElement('a');
      link.className = 'small';
      link.href = 'https://feriadosapi.com/calendario/'+year+'/CE/'+city;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Calendário '+year+' na Feriados API';
      links.push(link);
    }
  }
  byId('holiday-calendar-links').replaceChildren(...links);
  const groups = [
    ['Nacional','Nacionais'],
    ['Estadual','Estaduais · Ceará'],
    ['Municipal','Municipais · '+cearaCities.get(city)],
    ['Importado · conferir','Datas importadas para conferir']
  ];
  const container = byId('suggested-holidays');
  function suggestionItem({date,name}) {
    const item = document.createElement('li');
    const weekday = weekdays[cycleDay(Date.parse(date))%7];
    item.textContent = weekday+' · '+formatDate(date,true)+' · '+name;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Adicionar';
    button.setAttribute('aria-label','Adicionar '+name+' de '+formatDate(date,true));
    button.onclick = () => {
      const index = [...container.querySelectorAll('button')].indexOf(button);
      holidays.add(date);
      closedHolidayDays.add(date);
      saveTabDraft();
      applyHolidayChange('Feriado adicionado: '+name+'.');
      const remaining = container.querySelectorAll('button');
      (remaining[Math.min(index,remaining.length-1)] ?? byId('holiday')).focus();
    };
    item.append(button);
    return item;
  }
  container.replaceChildren(...(validPeriod ? groups.flatMap(([scope,title]) => {
    const entries = suggestions.filter(entry => entry.scope===scope);
    if (!entries.length && scope==='Importado · conferir') return [];
    const group = document.createElement('div');
    group.className = 'holiday-suggestion-group';
    const heading = document.createElement('h3');
    heading.textContent = title;
    group.append(heading);
    if (entries.length) {
      const list = document.createElement('ul');
      list.className = 'holiday-list';
      list.append(...entries.map(suggestionItem));
      group.append(list);
    } else {
      const empty = document.createElement('p');
      empty.className = 'small';
      empty.textContent = 'Nenhuma nova sugestão no período.';
      group.append(empty);
    }
    return [group];
  }) : []));
}
function updateHolidayList() {
  const start = byId('start').value;
  const end = byId('end').value;
  const input = byId('holiday');
  updateHolidaySuggestions(start,end);
  input.min = start;
  input.max = end;
  byId('add-holiday').disabled = !start || !end || start > end;
  if (input.value && (input.value < start || input.value > end)) input.value = '';
  byId('holidays').replaceChildren(...holidaysInRange(start,end).map(date => {
    const item = document.createElement('li');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remover';
    remove.setAttribute('aria-label','Remover feriado de '+formatDate(date));
    remove.onclick = () => {
      holidays.delete(date);
      closedHolidayDays.delete(date);
      applyHolidayChange('Feriado removido: '+formatDate(date)+'.');
      input.focus();
    };
    const label = document.createElement('label');
    label.className = 'holiday-open-option';
    const working = document.createElement('input');
    working.type = 'checkbox';
    working.checked = !holidayClosed(date);
    const hours = businessHours[7] ?? businessHours[cycleDay(Date.parse(date))%7];
    working.disabled = hours?.closed === true;
    working.onchange = () => {
      if (working.checked) closedHolidayDays.delete(date);
      else closedHolidayDays.add(date);
      applyHolidayChange('Expediente do feriado atualizado.');
    };
    label.append(working,'Expediente em '+formatDate(date));
    item.append(label,remove);
    return item;
  }));
}
function applyHolidayChange(message) {
  updateHolidayList();
  byId('holiday-status').textContent = message;
  markSchedulePending();
}
function addHoliday() {
  const input = byId('holiday');
  const date = input.value;
  if (!date || !input.checkValidity()) {
    byId('holiday-status').textContent = 'Escolha uma data dentro do período da escala.';
    input.focus();
    return;
  }
  if (holidays.has(date)) {
    byId('holiday-status').textContent = 'Essa data já está marcada como feriado.';
    return;
  }
  holidays.add(date);
  if (!byId('holiday-has-work').checked) closedHolidayDays.add(date);
  byId('holiday-has-work').checked = false;
  input.value = '';
  applyHolidayChange('Feriado marcado: '+formatDate(date)+'.');
  input.focus();
}
function saveSettings({start,end,mode,people}) {
  try {
    localStorage.setItem(tabStorageKey('escala5x2-v1'), JSON.stringify({
      start,end,mode,importedRange,clerkRecommendations,cityCode:byId('schedule-city').value,importedHolidaySuggestions,allowTwoCash:byId('allow-two-cash').checked,blockedOffDays:[...blockedOffDays],holidays:[...holidays],closedHolidayDays:[...closedHolidayDays],people:people.map(({name,role,shift,exceptionalSaturday,exceptionalSunday,exceptionalHoliday,shiftPreference,blockedShifts,personalNoOffDays,fixedOffDays,noWhatsappSupport,requiredOff,pendingRest,flexSunday,flexThirdSunday,shiftOverrides,roleOverrides,history,historyShifts,reliefRole,vacationStart,vacationEnd,medicalDates,weekendsOff,holidaysOff})=>({name,role,shift,exceptionalSaturday,exceptionalSunday,exceptionalHoliday,shiftPreference,blockedShifts,personalNoOffDays,fixedOffDays,noWhatsappSupport,requiredOff,pendingRest,flexSunday,flexThirdSunday,shiftOverrides,roleOverrides,history,historyShifts,reliefRole,vacationStart,vacationEnd,medicalDates,weekendsOff,holidaysOff}))
    }));
    return true;
  } catch { return false; }
}
function readTeam(start,end) {
  return teamRows().map(row => {
    const requiredOff = [...absencesByRow.get(row).selected].sort();
    const pendingRest = [...pendingRestByRow.get(row).selected].sort();
    const role = row.querySelector('[data-field="role"]').value;
    const weekendsOff = role===pharmacistRole && row.querySelector('[data-field="weekends-off"]').checked;
    const holidaysOff = role===pharmacistRole && row.querySelector('[data-field="holidays-off"]').checked;
    const medicalDates = [...medicalDatesByRow.get(row).selected].sort();
    const markedOff = new Set(requiredOff.filter(date => date >= start && date <= end && !medicalDates.includes(date)));
    const {selections,roles} = overridesByRow.get(row);
    const shiftOverrides = Object.fromEntries(selections);
    const roleOverrides = roles.size ? Object.fromEntries(roles) : undefined;
    const exceptionalSaturday=row.querySelector('[data-field="exceptional-saturday"]:checked:not(:disabled)') ? true : undefined;
    const exceptionalSunday=row.querySelector('[data-field="exceptional-sunday"]:checked:not(:disabled)') ? true : undefined;
    const exceptionalHoliday=row.querySelector('[data-field="exceptional-holiday"]:checked:not(:disabled)') ? true : undefined;
    const shiftPreference = row.querySelector('[data-field="shift-preference"]:checked')?.value ?? '';
    const blocked = [...row.querySelectorAll('[data-blocked-shift]:checked:not(:disabled)')].map(input => input.dataset.blockedShift);
    const blockedShifts = blocked.length ? blocked : undefined;
    const personalDays = [...row.querySelectorAll('[data-personal-no-off-day]:checked')].map(input => Number(input.dataset.personalNoOffDay));
    const personalNoOffDays = personalDays.length ? personalDays : undefined;
    const fixedDays = [...row.querySelectorAll('[data-fixed-off-day]:checked')].map(input => Number(input.dataset.fixedOffDay));
    const fixedOffDays = fixedDays.length ? fixedDays : undefined;
    const noWhatsappSupport = row.querySelector('[data-field="no-whatsapp-support"]').checked;
    const vacationStart = row.querySelector('[data-field="vacation-start"]').value;
    const vacationEnd = row.querySelector('[data-field="vacation-end"]').value;
    const reliefRole = role!==outsourcedDeliveryRole && row.querySelector('[data-field="relief-enabled"]').checked
      ? row.querySelector('[data-field="relief-role"]').value
      : '';
    return {name:row.querySelector('[data-field="name"]').value.trim(),role,shift:row.querySelector('[data-field="shift"]').value,row,exceptionalSaturday,exceptionalSunday,exceptionalHoliday,shiftPreference,blockedShifts,personalNoOffDays,fixedOffDays,noWhatsappSupport,requiredOff,markedOff,pendingRest,shiftOverrides,roleOverrides,reliefRole,vacationStart,vacationEnd,medicalDates,weekendsOff,holidaysOff,history:historyByRow.get(row),historyShifts:historyShiftsByRow.get(row),flexSunday:row.querySelector('[data-field="flex-sunday"]').checked,flexThirdSunday:row.querySelector('[data-field="flex-third-sunday"]').checked || undefined};
  });
}
function snapshotValue(key,value) {
  if (value instanceof Map) return {map:[...value]};
  if (value instanceof Set) return {set:[...value]};
  return value;
}
function restoreSnapshotValue(key,value) {
  if (value && Object.keys(value).length===1) {
    if (Array.isArray(value.map)) return new Map(value.map);
    if (Array.isArray(value.set)) return new Set(value.set);
  }
  return value;
}
function encodeGeneratedSchedule({computed,settings,fingerprint}) {
  const {people,dailyShifts,reliefCoverage,start,end,mode,dates,holidays,notices,pendingCompensations,
    allowShortage,allowSmallTeamShortage,allowTwoCash,cashRelief} = computed.schedule;
  const indexes = new Map(people.map((person,index) => [person,index]));
  const shiftsByDate = new Map([...dailyShifts].map(([date,assignments]) => [date,
    [...assignments].map(([person,shift]) => [indexes.get(person),shift])]));
  const coverageByDate = new Map([...reliefCoverage].map(([date,coverage]) => [date,
    [...coverage].map(([person,{colleague,...entry}]) => [indexes.get(person),{...entry,colleague:indexes.get(colleague)}])]));
  const schedule = {people,start,end,mode,dates,holidays,notices,pendingCompensations,allowShortage,allowSmallTeamShortage,allowTwoCash,cashRelief};
  const encodeSupport = support => [...(support ?? [])].map(([date,assignments]) => [date,
    [...assignments].map(([person,intervals]) => [indexes.get(person),intervals])]);
  return JSON.stringify({computed:{schedule,continuousDates:computed.continuousDates},
    shiftsByDate,coverageByDate,settings,fingerprint,
    whatsappByDate:encodeSupport(computed.schedule.whatsappSupport),
    counterByDate:encodeSupport(computed.schedule.counterSupport)
  },snapshotValue);
}
function decodeGeneratedSchedule(serialized) {
  const {computed,shiftsByDate,coverageByDate,settings,fingerprint,whatsappByDate = [],counterByDate = []} = JSON.parse(serialized,restoreSnapshotValue);
  const {schedule} = computed;
  const {people} = schedule;
  schedule.dailyShifts = new Map([...shiftsByDate].map(([date,assignments]) => [date,
    new Map(assignments.map(([index,shift]) => [people[index],shift]))]));
  schedule.reliefCoverage = new Map([...coverageByDate].map(([date,coverage]) => [date,
    new Map(coverage.map(([index,entry]) => [people[index],{...entry,colleague:people[entry.colleague]}]))]));
  const decodeSupport = entries => new Map(entries.map(([date,assignments]) => [date,
    new Map(assignments.map(([index,intervals]) => [people[index],intervals]))]));
  schedule.whatsappSupport = decodeSupport(whatsappByDate);
  schedule.counterSupport = decodeSupport(counterByDate);
  return {computed,settings,fingerprint};
}
function readGenerationInput() {
  const mode = byId('mode').value;
  const start = byId('start').value;
  const end = byId('end').value;
  const people = readTeam(start,end).map(({row,...person}) => person);
  const allowTwoCash = byId('allow-two-cash').checked;
  const settings = {businessHours,shiftHours,holidays,closedHolidayDays,blockedOffDays:new Set(selectedBlockedDays()),
    clerkRecommendations};
  const prior = importedRange ? {start:importedRange.start,end:importedRange.end} : null;
  const schedule = {start,end,mode,people,allowTwoCash,cashRelief:cashReliefEnabled(people)};
  const fingerprint = JSON.stringify({schedule,settings,prior,shiftHoursVersion:2,staffingVersion:61},(_,value) =>
    value instanceof Set ? [...value].sort() : value);
  return {schedule,settings,prior,fingerprint};
}
function setScheduleExports(enabled) {
  byId('csv').disabled = byId('pdf').disabled = byId('docx').disabled = !enabled;
}
function showGeneratedSchedule({computed,settings,fingerprint},current) {
  result = computed.schedule;
  CYCLE = result.people.some(person => person.days?.length===extendedCycle) ? extendedCycle : standardCycle;
  generatedFingerprint = fingerprint;
  continuousClerkDates.clear();
  for (const date of computed.continuousDates) continuousClerkDates.add(date);
  withScheduleSettings(settings,render);
  const selector = byId('coverage-date');
  const selected = selector.value;
  selector.replaceChildren(...result.dates.map(day => new Option(day.heading+' · '+day.label,day.iso)));
  if (result.dates.some(day => day.iso===selected)) selector.value = selected;
  selector.onchange = () => {
    const day = result.dates.find(item => item.iso===selector.value);
    const absences = medicalCoveragePreview(result,day);
    withScheduleSettings(settings,() => renderHourlyCoverage(result,day,absences));
  };
  byId('hourly-coverage').hidden = false;
  selector.onchange();
  setScheduleExports(current);
  if (!current) byId('status').textContent = 'Configurações alteradas. Clique em Gerar escala para aplicar.';
}
function withScheduleSettings(settings,callback) {
  const draft = {businessHours,shiftHours,holidays,closedHolidayDays,blockedOffDays,clerkRecommendations};
  function use(values) {
    ({businessHours,shiftHours,holidays,closedHolidayDays,blockedOffDays,clerkRecommendations} = values);
  }
  try {
    use(settings);
    callback();
  } finally {
    use(draft);
  }
}
function restoreGeneratedSchedule() {
  try {
    const serialized = localStorage.getItem(tabStorageKey('escala5x2-gerada'));
    if (!serialized) return;
    const saved = decodeGeneratedSchedule(serialized);
    showGeneratedSchedule(saved,saved.fingerprint===readGenerationInput().fingerprint);
  } catch {
    byId('status').textContent = 'Não foi possível restaurar a escala salva neste navegador.';
  }
}
function backToTop() {
  byId('page-title').focus({preventScroll:true});
  window.scrollTo({top:0,behavior:'instant'});
}
async function generate() {
  if (result && readGenerationInput().fingerprint===generatedFingerprint) {
    setScheduleExports(true);
    byId('error').hidden = true;
    byId('status').textContent = 'A escala já está atualizada.';
    return;
  }
  const dialog = byId('schedule-loading');
  if (dialog.open) return;
  const grid = byId('grid');
  const cancel = byId('cancel-generation');
  dialog.oncancel = event => {
    event.preventDefault();
    cancel.click();
  };
  dialog.showModal();
  grid.setAttribute('aria-busy','true');
  let generated;
  try {
    generated = await generateSchedule(cancel);
  } finally {
    cancel.onclick = null;
    grid.removeAttribute('aria-busy');
    dialog.close();
  }
  if (generated) backToTop();
}
let generationDiagnostic = '';
function reportGenerationStage(stage) {
  if (typeof document==='undefined' && typeof self.postMessage==='function') self.postMessage({progress:stage,diagnostic:generationDiagnostic});
}
function computeSchedule(schedule) {
  if (generalServicesOnly(schedule.people)) {
    schedule.people = schedule.people.map(person => ({...person,reliefRole:'',roleOverrides:undefined}));
  } else if (new Set(schedule.people.map(person=>person.role)).size===1) {
    schedule.people = schedule.people.map(person => reliefTargets(person.reliefRole).some(role=>hasCoverageRole(schedule.people,role))
      ? person : {...person,reliefRole:''});
  }
  if (importedRange) {
    importedRange = {...importedRange,end:isoDate(schedule.dates[0].date-DAY)};
    for (const person of schedule.people) {
      const entries = Object.entries(person.history ?? {});
      person.referenceDays = Object.fromEntries(entries.filter(([iso]) => iso>=schedule.start && iso<=schedule.end));
      person.history = Object.fromEntries(entries.filter(([iso]) => iso<schedule.start));
    }
  }
  const openingClerkCount = restrictedGroups(schedule.people)[1].members.length;
  const canCoverAdditionalRest = schedule.people.some(person =>
    person.role==='Balconista' && person.shift===shifts[2]) &&
    openingClerkCount>=2 && openingClerkCount<4;
  // A compact six-clerk team with strict daily staffing can use the dated
  // weekly repair directly, instead of searching all repeating-cycle combinations.
  // Final coverage, booked rests, holiday compensation and rotation checks
  // still run; if the dated search fails, retain the original search as fallback.
  const weeklyClerkRepair = schedule.mode==='rotate' && schedule.dates.length<=28 &&
    schedule.people.filter(person=>person.role==='Balconista').length===6 &&
    schedule.dates.some(day=>strictWeekdayCoverage(day.date)) &&
    strictSundayCoverage() && schedule.dates.some(day=>strictSaturdayCoverage(day.date)) &&
    !schedule.people.some(person=>person.reliefRole ||
      person.role===deliveryRole || person.role===outsourcedDeliveryRole || person.role==='WhatsApp');
  function trySchedule() {
    reportGenerationStage("Distribuindo folgas (ciclo de "+(CYCLE/7)+" semanas)");
    if (weeklyClerkRepair) {
      // Try both opening-rest capacities. On the strict dates the final
      // redistribution must still meet two opening and two closing clerks.
      for (const [allowClerkCoverRest,weeklyVariant] of [[false,0],[false,1],[false,2],[true,0],[true,3]]) {
        try {
          reportGenerationStage("Redistribuindo folgas semanais dos balconistas");
          prepareSchedule({...schedule,weeklyClerkRepair:true,allowClerkCoverRest,weeklyVariant});
          return;
        } catch (weeklyError) {
          generationDiagnostic = weeklyError.message;
          reportGenerationStage("Revendo a distribuição semanal");
        }
      }
    }
    try {
      prepareSchedule(schedule);
    } catch (error) {
      if (canCoverAdditionalRest) {
        try {
          prepareSchedule({...schedule,allowClerkCoverRest:true});
          return;
        } catch (coverError) {
          if (!(error instanceof CoverageError)) throw coverError;
        }
      }
      if (!(error instanceof CoverageError)) throw error;
      const allowSmallTeamShortage = schedule.people.filter(person => person.role==='Balconista').length===2;
      prepareSchedule({...schedule,allowShortage:true,allowSmallTeamShortage});
    }
  }
  CYCLE = standardCycle;
  try {
    trySchedule();
  } catch (error) {
    if (schedule.mode!=='rotate' || !schedule.people.some(person => person.flexThirdSunday)) throw error;
    CYCLE = extendedCycle;
    trySchedule();
  }
}
function computeInWorker(schedule,settings,prior,cancel) {
  return new Promise((resolve,reject) => {
    const worker = new Worker('schedule.js?v=folga-agendada-feriado-v1');
    let stage='Preparando a escala',diagnostic='';
    const title=byId('schedule-loading-title');
    title.textContent='Gerando escala…';
    const deadline=setTimeout(()=>{
      finish();
      reject(Error('O gerador atingiu o limite de 45 segundos sem encontrar uma escala válida. Confira as quantidades exigidas, o histórico e as folgas fixas ou reduza o período. Nenhuma regra foi ignorada. Etapa: '+stage+'.'+(diagnostic?' Conflito na tentativa semanal: '+diagnostic:'')));
    },45000);
    function finish() {
      clearTimeout(deadline);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
      cancel.onclick = null;
    }
    cancel.onclick = () => {
      finish();
      resolve(null);
    };
    worker.onmessage = ({data}) => {
      if (data.progress) { stage=data.progress; diagnostic=data.diagnostic || diagnostic; title.textContent=stage; return; }
      finish();
      if (data.error) {
        reject(data.cashCoverage ? new CashCoverageError(data.error) : Error(data.error));
      } else resolve(data);
    };
    worker.onerror = worker.onmessageerror = () => {
      finish();
      reject(Error('Não foi possível processar a escala. Recarregue a página e tente novamente.'));
    };
    try {
      worker.postMessage({schedule,...settings,importedRange:prior});
    } catch (error) {
      finish();
      reject(error);
    }
  });
}
async function generateSchedule(cancel) {
  const {schedule,settings,prior,fingerprint} = readGenerationInput();
  const {start,end,people} = schedule;
  try {
    if (!people.length || people.some(p => !p.name)) throw Error('Cadastre pelo menos uma pessoa e preencha todos os nomes.');
    const missingRole = people.find(person => !isTeamRole(person.role));
    if (missingRole) throw Error('Selecione uma função para '+missingRole.name+'.');
    const invalidVacation = people.find(person =>
      (person.vacationStart || person.vacationEnd) &&
      (!person.vacationStart || !person.vacationEnd || person.vacationStart > person.vacationEnd)
    );
    if (invalidVacation) throw Error('Confira as datas de início e fim das férias de '+invalidVacation.name+'.');
    const dates = buildDates(start,end);
    const shortDay = dates.find(day => {
      const {open,close,closed} = effectiveBusinessHours(cycleDay(day.date)%7,day.date);
      return !closed && (minutesOfDay(close)-minutesOfDay(open)+1440)%1440 < 564;
    });
    if (shortDay) throw Error('Em '+formatDate(shortDay.iso,true)+' o expediente precisa ter pelo menos 9h24 para comportar a jornada de 8h24 e o almoço.');
    if (importedRange && (dates[0].date>Date.parse(importedRange.end)+DAY ||
        dates.at(-1).date<Date.parse(importedRange.start)-DAY)) {
      throw Error('Escolha um período que se sobreponha ou seja contíguo ao CSV importado.');
    }
    saveTabDraft();
    const computed = await computeInWorker({...schedule,dates},settings,prior,cancel);
    if (!computed) {
      byId('status').textContent = 'Geração cancelada.';
      return;
    }
    const snapshot = {computed,settings,fingerprint};
    showGeneratedSchedule(snapshot,true);
    byId('error').hidden = true;
    try {
      localStorage.setItem(tabStorageKey('escala5x2-gerada'),encodeGeneratedSchedule(snapshot));
    } catch {
      byId('status').textContent = 'Escala gerada. Não foi possível salvá-la neste navegador.';
    }
    return true;
  } catch (error) {
    setScheduleExports(false);
    byId('error').textContent = error.message;
    byId('error').hidden = false;
    if (error instanceof CashCoverageError) byId('cash-coverage-option').hidden = false;
  }
}
function limitedRestTeam(people) {
  const staff = people.filter(person => person.role==='Caixa' || person.role==='Balconista');
  const hasLargeClerkShift = restrictedGroups(staff).some(group => group.label.startsWith('Balconista') && group.members.length>=4);
  return staff.length<=5 && !hasLargeClerkShift ? staff : [];
}
function smallTeamRestLimitApplies(date) {
  const weekday = cycleDay(date)%7;
  // Reduced special-day staffing is governed by the configured clerk count
  // and cashier coverage, not the combined normal-day one-rest limit.
  return !reducedClerkCountForDate(date) &&
    !effectiveBusinessHours(weekday,date).closed && !holidayClosed(isoDate(date));
}
function smallTeamRestError(day) {
  return new CoverageError('Em '+formatDate(day.iso,true)+', mais de um balconista ou caixa ficaria de folga. Com até cinco pessoas nessas funções, só uma pode folgar por dia de expediente. Confira as folgas agendadas, os dias bloqueados e a regra de duas folgas por semana.');
}
function prepareSchedule(schedule) {
  continuousClerkDates.clear();
  const people = schedule.people;
  const outsourced = people.filter(person => person.role===outsourcedDeliveryRole);
  const regularSchedule = {...schedule,outsourced,people:people.filter(person => person.role!==outsourcedDeliveryRole)};
  const {mode,dates,allowTwoCash,allowShortage,allowClerkCoverRest,allowSmallTeamShortage} = regularSchedule;
  const restTeam = limitedRestTeam(people);
  for (const person of people) {
    const fixed = person.fixedOffDays ?? [];
    if (person.role!==outsourcedDeliveryRole && fixed.length>2) {
      throw Error(person.name+' tem mais de duas folgas fixas na semana. A escala 5×2 permite até duas.');
    }
    const conflict = fixed.find(day => person.personalNoOffDays?.includes(day) || blockedOffDays.has(day));
    if (conflict!==undefined) throw Error('A folga fixa de '+person.name+' em '+weekdayNames[conflict]+' conflita com um dia bloqueado para folgas.');
  }
  for (const person of people) for (const {previous,day} of weekendRestPairs(person,dates,mode)) {
    const mandatory=date=>date<dates[0].date ? Boolean(person.history?.[isoDate(date)] && offOn(person,date)) :
      fixedRestOn(person,date) || person.weekendsOff || (person.role===generalServicesRole && cycleDay(date)%7===6) ||
      pendingRestOn(person,isoDate(date)) || pharmacistHolidayOff(person,isoDate(date));
    if (mandatory(previous) && mandatory(day.date)) throw weekendRestError({person,previous,day});
  }
  for (const person of people) for (const {date,iso} of dates) {
    if (!pendingRestOn(person,iso)) continue;
    const weekday = cycleDay(date)%7;
    if (person.markedOff?.has(iso) || fixedRestOn(person,date) || onLeave(person,iso) || holidayClosed(iso) ||
        effectiveBusinessHours(weekday,date).closed || personalRestBlocked(person,date) || allStaffWorkDay(date) ||
        sundayOff(mode,weekday) || (person.weekendsOff && weekday>=5) ||
        (person.role===generalServicesRole && weekday===6) || pharmacistHolidayOff(person,iso)) {
      throw Error('Em '+formatDate(iso,true)+', a folga pendente de '+person.name+' precisa cair em um dia disponível para trabalho.');
    }
  }
  const reservedRest = new Map();
  for (const day of dates) {
    if (!smallTeamRestLimitApplies(day.date)) continue;
    const fixed = restTeam.filter(person => !onLeave(person,day.iso) &&
      (person.markedOff?.has(day.iso) || fixedRestOn(person,day.date) || pendingRestOn(person,day.iso) || (person.weekendsOff && cycleDay(day.date)%7>=5)));
    if (fixed.length>1) {
      const names = fixed.map(person => person.name).join(' e ');
      throw Error('Em '+formatDate(day.iso,true)+', há folgas fixadas para '+names+
        '. A data permite uma só folga entre balconistas e caixas. Altere uma das folgas agendadas, fixas ou a configuração de fim de semana.');
    }
    if (fixed.length) reservedRest.set(day.date,fixed[0]);
  }
  for (const day of dates) {
    if (!restTeam.length || cycleDay(day.date)%7!==6 || day.date+6*DAY>dates.at(-1).date) continue;
    const week = Array.from({length:7},(_,index) => day.date+index*DAY);
    if (week.some(date => restTeam.some(person => onLeave(person,isoDate(date))))) continue;
    const capacity = week.reduce((total,date) => total+(smallTeamRestLimitApplies(date) ?
      Number(!allStaffWorkDay(date) || restTeam.some(person => scheduledRestOn(person,date))) : restTeam.length),0);
    if (capacity<2*restTeam.length) {
      throw Error('Na semana de '+formatDate(day.iso,true)+', não há dias disponíveis para dar duas folgas a cada balconista e caixa com o limite de uma pessoa de folga por dia de expediente.');
    }
  }
  for (const person of regularSchedule.people) for (const {date,iso} of dates) {
    if (!personalRestBlocked(person,date) || holidayClosed(iso) || onLeave(person,iso)) continue;
    if ((person.weekendsOff && cycleDay(date)%7===5) || pharmacistHolidayOff(person,iso)) {
      throw Error('Em '+formatDate(iso,true)+', a folga de '+person.name+' conflita com a opção “Não folga nos dias”.');
    }
  }
  for (const person of people) for (const day of dates) {
    const shift = person.shiftOverrides?.[day.iso];
    if (!shift) continue;
    const weekday = cycleDay(day.date)%7;
    const reason = onLeave(person,day.iso) ? 'há férias ou atestado registrado'
      : fixedRestOn(person,day.date) ? 'há uma folga fixa nesse dia da semana'
      : person.markedOff?.has(day.iso) ? 'há uma folga agendada'
      : pendingRestOn(person,day.iso) ? 'há uma folga pendente'
      : effectiveBusinessHours(weekday,day.date).closed ? 'a empresa está fechada'
      : person.role===generalServicesRole && weekday===6 ? 'Serviços gerais tem folga fixa aos domingos'
      : sundayOff(mode,weekday) || (person.weekendsOff && weekday>=5) || pharmacistHolidayOff(person,day.iso)
        ? 'a configuração prevê folga nessa data' : '';
    if (reason) throw Error('Em '+formatDate(day.iso,true)+', o turno definido para '+person.name+' conflita com a escala: '+reason+'.');
  }
  const cashiers = people.filter(person => person.role==='Caixa');
  for (const role of allowSmallTeamShortage ? [] : ['Caixa','Balconista'].filter(role=>hasCoverageRole(people,role))) {
    for (const day of dates) {
      const staff = regularSchedule.people.filter(person => roleOnDate(person,day.iso)===role || coversRole(person,role));
      const window = coverageWindow(day);
      if (!window) continue;
      if (staff.every(person => onLeave(person,day.iso) || fixedRestOn(person,day.date) || person.markedOff?.has(day.iso))) {
        throw hourlyCoverageError({role,day,from:window.start,to:window.end});
      }
      if (staggeredLunchDay(day.date)) continue;
      const configured = specialStaffDay(day.date) && !staff.some(person=>exceptionalWeekendFixed(person,day.date))
        ? shifts.slice(0,3) : [...shifts.slice(0,3),exceptionalShift];
      const intervals = configured.flatMap(shift => coverageIntervals(null,null,day,role,window,shift));
      const gap = firstCoverageGap(window,intervals);
      if (gap) throw hourlyCoverageError({role,day,...gap});
    }
  }
  const overlappingRequests = dates.find(day => !sundayOff(mode,cycleDay(day.date)) && cashRestLimitApplies(day.date) &&
    cashiers.filter(person => !onLeave(person,day.iso) && (fixedRestOn(person,day.date) || person.markedOff?.has(day.iso))).length>1);
  if (overlappingRequests && !allowSmallTeamShortage) throw cashRestConflictError(overlappingRequests);
  const drivers = people.filter(person => person.role===deliveryRole);
  if (drivers.length) {
    const deliveryStaff = people.filter(person => person.role===deliveryRole ||
      person.role===outsourcedDeliveryRole || coversRole(person,deliveryRole));
    const impossible = dates.find(day => deliveryDayOpen(day) &&
      deliveryStaff.filter(person => !onLeave(person,day.iso) && !fixedRestOn(person,day.date) && !person.markedOff?.has(day.iso)).length <
        (staggeredLunchDay(day.date) ? 1 : 2));
    if (impossible) throw deliveryCoverageError(impossible);
    if (mode==='rotate' && drivers.length===2 && outsourced.length===1 &&
        drivers.every(person => !person.flexSunday && !person.flexThirdSunday && !person.fixedOffDays?.length) && !hasDeliveryRelief(regularSchedule.people)) {
      const sundays = dates.filter(day => day.label==='Dom');
      const four = sundays.find((_,index) => {
        const run = sundays.slice(index,index+4);
        return run.length===4 && run.every(day => deliveryDayOpen(day) &&
          drivers.every(person => !onLeave(person,day.iso)));
      });
      if (four) {
        throw Error('A partir de '+formatDate(four.iso,true)+', há quatro domingos seguidos que exigem dois entregadores. Com os dois titulares em domingos alternados, o terceirizado precisaria cobrir os quatro, mas pode trabalhar até três domingos seguidos.');
      }
    }
  }
  for (const person of people) {
    person.compensations = new Map();
    delete person.rebuildCashWeekdays;
    delete person.datedClerkDraft;
    if (person.role===outsourcedDeliveryRole) person.deliveryWorkDates = new Set();
    person.regularRestByDate = new Map();
    person.extraHolidayRest = new Set();
  }
  if (regularSchedule.people.length) allocate(regularSchedule.people,mode,dates,allowTwoCash,allowShortage,allowClerkCoverRest,allowSmallTeamShortage,regularSchedule.weeklyClerkRepair);
  const repairWeeks = new Map();
  if (regularSchedule.weeklyClerkRepair) for (const day of dates) {
    const week = sundayWeekStart(day.date);
    if (!repairWeeks.has(week)) {
      const error = new CoverageError('Não foi possível manter a cobertura obrigatória dos balconistas na semana de '+formatDate(isoDate(week),true)+'.');
      error.sundayRestRule = true;
      repairWeeks.set(week,error);
    }
  }
  for (const day of dates) {
    if (regularSchedule.people.some(person => (scheduledRestException(person,day.date) &&
        !holidayClosed(day.iso) && !onLeave(person,day.iso) && !regularOffOn(person,day.date)) ||
        (requestedFixedRestOn(person,day.date) && displacedFixedRests(person,day.date).includes(day.date)))) {
      repairWeeks.set(sundayWeekStart(day.date),new CoverageError('Em '+formatDate(day.iso,true)+
        ', não foi possível acomodar a folga agendada com as demais regras de cobertura e descanso.'));
    }
  }
  // With two regular cashiers and counter relief, the two roles share staff.
  // Solve their weekly rests together (cashiers first) instead of exhaustively
  // searching an independent clerk distribution before considering relief.
  // This also checks hourly coverage and all booked/weekend rests before accepting.
  if (regularSchedule.cashRelief && (clerkRecommendations.sunday==='2-2' ||
      (mode==='rotate' && dates.some(({date})=>reducedSundayRestPair(date-7*DAY,date)))) &&
      people.some(person=>person.role==='Balconista' && coversRole(person,'Caixa'))) {
    for (const day of dates) {
      const week=sundayWeekStart(day.date);
      if (!repairWeeks.has(week)) repairWeeks.set(week,new CoverageError(
        'Não foi possível distribuir as folgas mantendo a cobertura de caixas e balconistas na semana de '+formatDate(isoDate(week),true)+
        '. Confira as folgas agendadas e a disponibilidade dos folguistas.'));
    }
  }
  while (true) {
    for (const person of people) person.compensations = new Map();
    reportGenerationStage("Ajustando folgas e feriados");
    applyWeeklyHolidayRules(regularSchedule,repairWeeks,reservedRest);
    repairIndependentDelivery(regularSchedule);
    planCompensations(regularSchedule);
    regularSchedule.dailyShifts = assignDailyShifts(regularSchedule);
    applyReliefCoverage(regularSchedule);
    checkReliefRest(regularSchedule);
    const restConflict = !allowSmallTeamShortage && dates.find(day => !sundayOff(mode,cycleDay(day.date)) && cashRestLimitApplies(day.date) &&
      cashiers.filter(person => !onLeave(person,day.iso) && offOn(person,day.date)).length>1);
    clerkRestCoverageConflict(regularSchedule);
    const hourlyGap = ensureHourlyCoverage(regularSchedule);
    const cashConflict = cashCoverageConflict(regularSchedule,allowShortage);
    for (const person of outsourced) person.deliveryWorkDates.clear();
    Object.assign(schedule,regularSchedule,{people});
    applyOutsourcedDeliveryCoverage(schedule);
    const deliveryConflict = deliveryCoverageConflict(schedule);
    const extraRestConflict = clerkRestCoverageConflict(schedule);
    const reducedClerkConflict = hasCoverageRole(people,'Balconista') && dates.find(day => {
      if (!staggeredLunchDay(day.date) || sundayOff(mode,cycleDay(day.date))) return false;
      const {minimum,limit} = roleStaffBounds('Balconista',day.date,mode,people.length);
      const working = people.filter(person => !offOn(person,day.date) &&
        (coverageFor(schedule,person,day.date)?.role ?? person.role)==='Balconista').length;
      return working<minimum || working>limit;
    });
    const clerkConflict = sundayClerkConflict(schedule);
    const holidayRestConflict=consecutiveHolidayRestConflict(schedule);
    const weekendRestConflict=consecutiveWeekendRestConflict(schedule);
    const unplacedBooking = dates.find(({date,iso}) => people.some(person =>
      person.markedOff?.has(iso) && !offOn(person,date)));
    const teamRestConflict = dates.find(({date,iso}) => smallTeamRestLimitApplies(date) &&
      restTeam.filter(person => !onLeave(person,iso) && offOn(person,date)).length>1);
    const conflict = unplacedBooking || teamRestConflict || weekendRestConflict?.day || holidayRestConflict?.day || (clerkConflict && (strictSundayCoverage() || (strictSaturdayCoverage(clerkConflict.date) || strictWeekdayCoverage(clerkConflict.date)))) || (allowSmallTeamShortage ? deliveryConflict :
      (restConflict || hourlyGap?.day || cashConflict || extraRestConflict || reducedClerkConflict || clerkConflict || deliveryConflict));
    if (!conflict) break;
    const week = sundayWeekStart(conflict.date);
    const error = unplacedBooking ? new CoverageError('Em '+formatDate(unplacedBooking.iso,true)+
      ', não foi possível preservar a folga agendada e redistribuir as demais folgas da semana. Confira os dias disponíveis.')
      : teamRestConflict ? smallTeamRestError(teamRestConflict)
      : weekendRestConflict ? weekendRestError(weekendRestConflict)
      : holidayRestConflict ? holidayPairError(holidayRestConflict)
      : clerkConflict && (strictSundayCoverage() || (strictSaturdayCoverage(clerkConflict.date) || strictWeekdayCoverage(clerkConflict.date))) ? sundayClerkError(clerkConflict)
      : restConflict ? cashRestConflictError(restConflict)
      : hourlyGap ? hourlyCoverageError(hourlyGap)
      : cashConflict ? cashCoverageError(conflict,regularSchedule)
      : extraRestConflict ? clerkRestCoverageError(conflict)
      : reducedClerkConflict ? new CoverageError('Em '+formatDate(conflict.iso,true)+', não foi possível manter a quantidade configurada de balconistas no expediente reduzido.')
      : clerkConflict ? sundayClerkError(conflict) : deliveryCoverageError(conflict);
    if (repairWeeks.has(week)) throw error;
    repairWeeks.set(week,error);
  }
  for (const day of dates) {
    if (clerkRecommendation(day.date) && people.filter(person => !offOn(person,day.date) &&
      (coverageFor(schedule,person,day.date)?.role ?? person.role)==='Balconista').length===1) {
      continuousClerkDates.add(day.date);
    }
  }
  restoreReferenceShifts(schedule);
  assignIntermediateClerkWithoutPharmacist(schedule);
  applyShiftPreferences(schedule);
  assignWeekendDeliveryShifts(schedule);
  rotateSpecialDayShifts(schedule);
  const deliveryConflict = deliveryCoverageConflict(schedule);
  if (deliveryConflict) throw deliveryCoverageError(deliveryConflict);
  reinforceClerkClosing(schedule);
  clerkRestCoverageConflict(schedule);
  const hourlyGap = ensureHourlyCoverage(schedule);
  if (hourlyGap && !allowSmallTeamShortage) throw hourlyCoverageError(hourlyGap);
  const extraRestConflict = clerkRestCoverageConflict(schedule);
  if (extraRestConflict && !allowSmallTeamShortage) throw clerkRestCoverageError(extraRestConflict);
  const clerkConflict = sundayClerkConflict(schedule);
  if (clerkConflict && (!allowSmallTeamShortage || strictSundayCoverage() || (strictSaturdayCoverage(clerkConflict.date) || strictWeekdayCoverage(clerkConflict.date)))) throw sundayClerkError(clerkConflict);
  const weekendRestConflict=consecutiveWeekendRestConflict(schedule);
  if (weekendRestConflict) throw weekendRestError(weekendRestConflict);
  const holidayRestConflict=consecutiveHolidayRestConflict(schedule);
  if (holidayRestConflict) throw holidayPairError(holidayRestConflict);
  for (const person of people) for (const day of dates) {
    const shift = person.shiftOverrides?.[day.iso];
    if (!shift) continue;
    const assigned = schedule.dailyShifts.get(day.date)?.get(person) ?? person.shift;
    const manualRole = person.roleOverrides?.[day.iso];
    if (offOn(person,day.date) || assigned!==shift ||
      (manualRole && (coverageFor(schedule,person,day.date)?.role ?? person.role)!==manualRole)) {
      throw Error('Em '+formatDate(day.iso,true)+', não foi possível manter '+person.name+' no '+shift+' definido para essa data. Confira as regras de cobertura e de folgas.');
    }
  }
  for (const person of people) for (const day of dates) {
    if (fixedRestOn(person,day.date) && !onLeave(person,day.iso) &&
        (person.role===outsourcedDeliveryRole ? !offOn(person,day.date) : !regularOffOn(person,day.date))) {
      throw Error('Em '+formatDate(day.iso,true)+', não foi possível preservar a folga fixa de '+person.name+'. Confira os conflitos de cobertura e as demais folgas.');
    }
  }
  for (const person of people) for (const day of dates) {
    if (!exceptionalWeekendFixed(person,day.date) || offOn(person,day.date)) continue;
    if ((schedule.dailyShifts.get(day.date)?.get(person) ?? person.shift)!==exceptionalShift) {
      throw new CoverageError('Em '+formatDate(day.iso,true)+', não foi possível manter o turno excepcional de '+person.name+' e a cobertura necessária. Confira as opções de fim de semana e os turnos definidos.');
    }
  }
  balanceThreeTwoClerks(schedule);
  assignCoverageSupport(schedule);
  result = schedule;
}
function cycleDay(date) {
  return ((date-MONDAY)/DAY%CYCLE+CYCLE)%CYCLE;
}
function isoDate(date) {
  return new Date(date).toISOString().slice(0,10);
}
function continuesHistory(person,pattern,first,mode,workEverySunday = false,reliefRotation = false,reducedSundayFlex = false) {
  const history = person.history;
  const previous = date => history[isoDate(date)];
  const regularOff = date => date>=first ? pattern[cycleDay(date)] : /^F[AO]?$/.test(previous(date) ?? '');
  const actualOff = date => date>=first ? pattern[cycleDay(date)] || scheduledRestOn(person,date) || pendingRestOn(person,isoDate(date)) || holidayClosed(isoDate(date)) || pharmacistHolidayOff(person,isoDate(date)) : previous(date) !== 'T';
  const extraHoliday = date => date>=first
    ? holidayClosed(isoDate(date)) && !regularOff(date)
    : previous(date)==='FH';
  for (const [length,off] of [[6,false],[3,true]]) {
    for (let start=first-(length-1)*DAY;start<first;start+=DAY) {
      const days = Array.from({length},(_,i) => start+i*DAY);
      if (days.every(day => (day>=first || previous(day)) && !onLeave(person,isoDate(day)) &&
        actualOff(day)===off) && !(off && days.some(day => extraHoliday(day) || holidays.has(isoDate(day))))) return false;
    }
  }
  const firstWeek = Array.from({length:7},(_,i) => sundayWeekStart(first)+i*DAY);
  if (firstWeek.every(day => !onLeave(person,isoDate(day)) && (day>=first || previous(day))) && firstWeek.filter(regularOff).length !== 2) return false;
  if (mode === 'rotate' && !workEverySunday) {
    const nextSunday = first+(6-cycleDay(first)%7)*DAY;
    const lastSunday = nextSunday-7*DAY;
    const flexSunday = person.flexSunday || person.flexThirdSunday || person.role === 'WhatsApp' || reliefRotation || reducedSundayFlex;
    const scheduledRestPair = regularOff(lastSunday) && regularOff(nextSunday) &&
      sundayRestPairException(person,lastSunday,nextSunday);
    if (!flexSunday && !scheduledRestPair && previous(lastSunday) &&
      ![lastSunday,nextSunday].some(day => onLeave(person,isoDate(day))) &&
      regularOff(lastSunday)===regularOff(nextSunday)) return false;
    if (flexSunday) {
      const limit = person.flexThirdSunday && CYCLE===extendedCycle ? 3 : 2;
      for (let i=0;i<limit;i++) {
        const streak = Array.from({length:limit+1},(_,j) => lastSunday+(j-i)*7*DAY);
        if (streak.every(day => (day>=first || previous(day)) && !onLeave(person,isoDate(day)) && previous(day)!=='FH' && !(day>=first && holidayClosed(isoDate(day))) && !regularOff(day))) return false;
      }
    }
  }
  return true;
}
function holidayClosed(iso) {
  if (!holidays.has(iso)) return false;
  return closedHolidayDays.has(iso) ||
    (businessHours[7] ?? businessHours[cycleDay(Date.parse(iso))%7])?.closed === true;
}
function pharmacistHolidayOff(person,iso) {
  return person.role===pharmacistRole && person.holidaysOff && holidays.has(iso);
}
function additionalHolidayOff(person,iso,date) {
  const past = person.history?.[iso];
  if (past) return past === 'FH';
  if (person.role===outsourcedDeliveryRole || onLeave(person,iso) || cycleDay(date)%7===6) return false;
  return Boolean(person.extraHolidayRest?.has(date)) || ((holidayClosed(iso) || pharmacistHolidayOff(person,iso)) && !regularOffOn(person,date));
}
function onMedicalLeave(person,iso) {
  return person.history?.[iso] === 'AT' || Boolean(person.medicalDates?.includes(iso));
}
function onLeave(person,iso) {
  return onMedicalLeave(person,iso) || onVacation(person,iso);
}
function onVacation(person,iso) {
  return person.history?.[iso] === 'FE' ||
    Boolean(person.vacationStart && person.vacationEnd && iso>=person.vacationStart && iso<=person.vacationEnd);
}
function pendingRestOn(person,iso) {
  const saved = person.history?.[iso];
  return saved ? saved==='FP' : Boolean(person.pendingRest?.includes(iso));
}
function offOn(person,date) {
  const iso = isoDate(date);
  if (onLeave(person,iso) || pendingRestOn(person,iso)) return true;
  const past = person.history?.[iso];
  if (person.role===outsourcedDeliveryRole) return past ? past!=='T' : !person.deliveryWorkDates?.has(date);
  return past ? past !== 'T' : holidayClosed(iso) || pharmacistHolidayOff(person,iso) || regularOffOn(person,date) || person.extraHolidayRest?.has(date) || person.compensations?.has(date);
}
function sundayWeekStart(date) {
  return date-((cycleDay(date)+1)%7)*DAY;
}
function regularOffOn(person,date) {
  const past = person.history?.[isoDate(date)];
  return past ? /^F[AO]?$/.test(past) : person.regularRestByDate?.get(date) ?? person.days?.[cycleDay(date)];
}
function referenceRestCost(person,pattern,dates) {
  return dates.reduce((cost,date) => {
    const mark = person.referenceDays?.[isoDate(date)];
    return cost + Number(Boolean(mark) && pattern.includes(date)!==/^F[AO]?$/.test(mark));
  },0);
}
function hasAdjacentWeeklyRest(person,pattern,weekStart,first) {
  const rest = date => date>=first ? pattern.includes(date) : regularOffOn(person,date);
  return Array.from({length:6},(_,index) => weekStart+index*DAY)
    .some(date => rest(date) && rest(date+DAY));
}
// Use the previous two weeks (including imported history) to avoid cycling
// between only two weekdays when a third available weekday exists.
function servicesWeeklyRotationCost(person,pattern,first) {
  return pattern.filter(date=>cycleDay(date)%7<6).reduce((cost,date)=>{
    for (const [weeks,weight] of [[1,100],[2,10],[3,1]]) {
      const previous=date-weeks*7*DAY;
      if ((previous>=first || person.history?.[isoDate(previous)]) && regularOffOn(person,previous)) cost+=weight;
    }
    return cost;
  },0);
}
function repeatedWeeklyRest(person,pattern,first) {
  return pattern.filter(date => {
    const previous = date-7*DAY;
    return cycleDay(date)%7<6 && (previous>=first || person.history?.[isoDate(previous)]) &&
      regularOffOn(person,previous);
  }).length;
}
function preservesRestRuns(person,start,end,extra,periodEnd = Infinity,periodStart = -Infinity) {
  const days=[];
  for (let date=start-5*DAY;date<=end+5*DAY;date+=DAY) {
    const iso=isoDate(date);
    const known=(date>=periodStart || person.history?.[iso]) && date<=periodEnd &&
      (!importedRange || iso>importedRange.end || person.history?.[iso]) && !onLeave(person,iso);
    days.push({known,off:known && (date===extra || Boolean(offOn(person,date))),holiday:holidays.has(iso)});
  }
  for (let i=0;i<days.length-5;i++) {
    for (const length of [3,4,6]) {
      if (i+length<=5) continue;
      const group=days.slice(i,i+length);
      if (!group.every(day=>day.known)) continue;
      if (length===6 && group.every(day=>!day.off)) return false;
      if (length<6 && group.every(day=>day.off) && (length===4 || !group.some(day=>day.holiday))) return false;
    }
  }
  return true;
}
function applyWeeklyHolidayRules(schedule,repairWeeks,reservedRest) {
  const {dates,people,mode,allowTwoCash} = schedule;
  const first = dates[0].date;
  const last = dates.at(-1).date;
  const affectedWeeks = new Set(dates.filter(day => holidays.has(day.iso)).map(day => sundayWeekStart(day.date)));
  const precedingSaturdays = new Set([...holidays].flatMap(iso => {
    const date = Date.parse(iso);
    if (cycleDay(date)%7>=5 || !cashRestLimitApplies(date)) return [];
    const saturday = sundayWeekStart(date)-DAY;
    return saturday>=first && saturday<=last && cashRestLimitApplies(saturday) ? [saturday] : [];
  }));
  for (const saturday of precedingSaturdays) affectedWeeks.add(sundayWeekStart(saturday));
  for (const week of repairWeeks.keys()) affectedWeeks.add(week);
  if (people.some(person=>person.datedClerkDraft) || generalServicesOnly(people))
    for (const day of dates) affectedWeeks.add(sundayWeekStart(day.date));
  const weeklyCashRest = people.some(person => person.rebuildCashWeekdays);
  const cashOnlyWeeks = new Set();
  if (weeklyCashRest) for (const day of dates) {
    const week = sundayWeekStart(day.date);
    if (!affectedWeeks.has(week)) cashOnlyWeeks.add(week);
  }
  for (const week of cashOnlyWeeks) affectedWeeks.add(week);
  for (const person of people) for (const iso of Object.keys(person.referenceDays ?? {})) {
    affectedWeeks.add(sundayWeekStart(Date.parse(iso)));
  }
  for (const person of people) {
    person.regularRestByDate = person.datedClerkDraft ? new Map(dates.map(day=>
      [day.date,datedDraftRest(person,person.days,day.date)])) : new Map();
    person.extraHolidayRest = new Set();
  }
  const holidayRuns = holidayRunsInPeriod(dates);
  const holidayPairs = consecutiveOpenHolidayPairs(dates);
  const restTeam = limitedRestTeam(people);
  for (const sunday of [...affectedWeeks].sort((a,b) => a-b)) {
    reportGenerationStage("Ajustando semana de "+formatDate(isoDate(sunday),true));
    const repair = repairWeeks.has(sunday);
    const days = Array.from({length:7},(_,i) => sunday+i*DAY);
    const saturday = days[6];
    const saturdayCashRest = precedingSaturdays.has(saturday);
    const fixedDays = days.filter(date => date<first);
    const editable = days.filter(date => date>=first);
    for (const person of people) {
      for (const date of editable) {
        const iso = isoDate(date);
        if (cycleDay(date)%7!==6 && holidays.has(iso) && !onLeave(person,iso) &&
            (holidayClosed(iso) || regularOffOn(person,date) || person.markedOff?.has(iso)) &&
            !(person.weekendsOff && cycleDay(date)%7===5) && !fixedRestOn(person,date)) person.extraHolidayRest.add(date);
      }
    }
    const roles = cashOnlyWeeks.has(sunday) ? ['Caixa'] : [...new Set(people.map(person => person.role))];
    if (repair && roles.includes('Caixa')) roles.unshift(...roles.splice(roles.indexOf('Caixa'),1));
    const weekDates = dates.filter(day => sundayWeekStart(day.date) === sunday);
    const weekHolidayPairs=holidayPairs.filter(pair=>pair.some(day=>day.date>=sunday && day.date<=saturday));
    const independentDelivery = repair && roles.includes(deliveryRole) && !hasDeliveryRelief(people);
    if (independentDelivery) roles.unshift(...roles.splice(roles.indexOf(deliveryRole),1));
    const placedRoles = new Set();
    function placeRole(roleIndex) {
      if (roleIndex===roles.length) {
        if (!repair) return true;
        const trial = deliveryCoverageTrial(schedule,weekDates.at(-1).date);
        trial.dates = weekDates;
        clerkRestCoverageConflict(trial);
        if (deliveryCoverageConflict(trial) || (!schedule.allowSmallTeamShortage &&
            (ensureHourlyCoverage(trial) || cashCoverageConflict(trial,schedule.allowShortage) ||
            clerkRestCoverageConflict(trial) || sundayClerkConflict(trial)))) return false;
        return weekDates.every(day => roles.every(role => {
          if (holidayClosed(day.iso) || sundayOff(mode,cycleDay(day.date)) || allStaffWorkDay(day.date)) return true;
          const workers = people.filter(person => !offOn(person,day.date) &&
            (coverageFor(trial,person,day.date)?.role ?? person.role) === role);
          const {minimum,limit} = roleStaffBounds(role,day.date,mode,people.length);
          if (schedule.allowSmallTeamShortage && ['Caixa','Balconista'].includes(role)) return true;
          const required = schedule.allowShortage && role==='Balconista' && !clerkSunday(day.date,mode) && !strictSaturdayCoverage(day.date) && !strictWeekdayCoverage(day.date) ? 0 : minimum;
          return workers.length>=required && workers.length<=limit;
        }));
      }
      const role = roles[roleIndex];
      const members = people.filter(person => person.role === role);
      let preferSaturdayRest = role==='Caixa' && saturdayCashRest;
      const moveSunday = repair && mode==='rotate' && ['Balconista','Caixa','WhatsApp',deliveryRole].includes(role) &&
        (repairWeeks.get(sunday)?.sundayRestRule || (['Balconista','Caixa'].includes(role) &&
         (restTeam.length>0 || ((clerkRecommendations.sunday==='2-2' || reducedSundayRestPair(sunday-7*DAY,sunday) || reducedSundayRestPair(sunday,sunday+7*DAY)) &&
          people.some(person => person.role==='Balconista' && coversRole(person,'Caixa'))))));
      // If a future Sunday already has every clerk slot explicitly assigned,
      // the other clerks necessarily rest then. Avoid scheduling their rest on
      // this Sunday as well, before searching the combinations of weekdays.
      const nextSunday=sunday+7*DAY;
      const nextIso=isoDate(nextSunday);
      const futurePinned=role==='Balconista' && strictSundayCoverage() && nextSunday<=last &&
          clerkSunday(nextSunday,mode) && !reducedClerkCountForDate(nextSunday)
        ? people.filter(person=>person.shiftOverrides?.[nextIso] &&
          roleOnDate(person,nextIso)==='Balconista' && !onLeave(person,nextIso)) : [];
      const nextFilled=futurePinned.length===4 && shifts.slice(0,2).every(shift=>
        futurePinned.filter(person=>staffingShift(person.shiftOverrides[nextIso],nextSunday,'Balconista')===shift).length===2);
      const mustWorkSunday=person=> (
        [sunday-14*DAY,sunday-7*DAY].every(date=>(date>=first || person.history?.[isoDate(date)]) && offOn(person,date)) &&
        reducedSundayTripleApplies(person,sunday-14*DAY,sunday-7*DAY,sunday,mode)) ||
        (sunday-7*DAY>=first || person.history?.[isoDate(sunday-7*DAY)]) &&
          sundayRestPairApplies(person,sunday-7*DAY,sunday,mode) && offOn(person,sunday-7*DAY) ||
        nextFilled && !futurePinned.includes(person) && !person.reliefRole &&
          sundayRestPairApplies(person,sunday,nextSunday,mode);
      const sundayIso=isoDate(sunday);
      const forcedWorkers=members.filter(person=>!onLeave(person,sundayIso) && roleOnDate(person,sundayIso)===role &&
        (mustWorkSunday(person) || person.shiftOverrides?.[sundayIso]));
      const availableRelief=members.some(person=>coversRole(person,'Caixa') && !onLeave(person,sundayIso) &&
        !person.markedOff?.has(sundayIso) && !fixedRestOn(person,sunday));
      const filledSunday=role==='Balconista' && strictSundayCoverage() && clerkSunday(sunday,mode) &&
        !availableRelief && forcedWorkers.length===sundayClerkCounts(sunday)[0];
      const options = members.map(person => {
        const recorded = repair ? fixedDays.filter(date => person.history?.[isoDate(date)]) : fixedDays;
        const fixed = recorded.filter(date => regularOffOn(person,date));
        const required = editable.filter(date => {
          const iso = isoDate(date);
          if (fixedRestOn(person,date) || (person.weekendsOff && cycleDay(date)%7>=5)) return true;
          if (requestedFixedRestOn(person,date) && displacedFixedRests(person,date).includes(date)) return false;
          if (cycleDay(date)%7===6) {
            return person.role===generalServicesRole || (!moveSunday && regularOffOn(person,date)) || holidayClosed(iso) || pharmacistHolidayOff(person,iso) ||
              person.markedOff?.has(iso);
          }
          return !holidays.has(iso) && person.markedOff?.has(iso);
        });
        const prohibited = date => person.shiftOverrides?.[isoDate(date)] || pendingRestOn(person,isoDate(date)) ||
          person.weekendsOff || (!moveSunday && cycleDay(date)%7===6) || holidays.has(isoDate(date)) ||
          allStaffWorkDay(date) || personalRestBlocked(person,date) ||
          (repair && restTeam.includes(person) && !onLeave(person,isoDate(date)) &&
            reservedRest.has(date) && reservedRest.get(date)!==person);
        // The cycle is only a draft for dates before the period with no imported record.
        const unknownDays = fixedDays.filter(date => !recorded.includes(date) &&
          (person.weekendsOff ? cycleDay(date)%7>=5 :
            cycleDay(date)%7===6 && !moveSunday ? regularOffOn(person,date) : !prohibited(date))).length;
        const choices = editable.filter(date => !required.includes(date) && !prohibited(date));
        const count = 2-fixed.length-required.length;
        const pairs = [[],...choices.map(date => [date]),
          ...choices.flatMap((date,i) => choices.slice(i+1).map(other => [date,other]))]
          .filter(pair => pair.length<=count && pair.length+unknownDays>=count);
        const preferredRestDates = new Set(choices.filter(date => preferFirstRest(cycleDay(date)%7) &&
          !effectiveBusinessHours(cycleDay(date)%7,date).closed &&
          !people.some(other => other!==person && !onLeave(other,isoDate(date)) && regularOffOn(other,date))));
        const preferredRestCount = pattern => pattern.filter(date => preferredRestDates.has(date)).length;
        const avoidSundayRest=editable.includes(sunday) && mustWorkSunday(person);
        const previousSaturday=saturday-7*DAY;
        const avoidSaturdayRest=saturday>=first && saturday<=last &&
          (previousSaturday>=first || person.history?.[isoDate(previousSaturday)]) &&
          saturdayRestPairApplies(person,previousSaturday,saturday) && offOn(person,previousSaturday);
        const patterns = pairs.map(pair => [...required,...pair])
          .filter(pattern => (!avoidSundayRest || !pattern.includes(sunday)) &&
            (!avoidSaturdayRest || !pattern.includes(saturday)) &&
            (!filledSunday || forcedWorkers.includes(person) || pattern.includes(sunday) || onLeave(person,sundayIso))).sort((a,b) =>
          (role===generalServicesRole ? servicesWeeklyRotationCost(person,a,first)-servicesWeeklyRotationCost(person,b,first) : 0) ||
          (role===generalServicesRole ? 0 : referenceRestCost(person,a,editable)-referenceRestCost(person,b,editable)) ||
          preferredRestCount(b)-preferredRestCount(a) ||
          Number(hasAdjacentWeeklyRest(person,a,sunday,first))-Number(hasAdjacentWeeklyRest(person,b,sunday,first)) ||
          repeatedWeeklyRest(person,a,first)-repeatedWeeklyRest(person,b,first) ||
          b.filter(date => person.days[cycleDay(date)]).length-a.filter(date => person.days[cycleDay(date)]).length
        );
        const flexibleHolidays = editable.filter(date => {
          const iso = isoDate(date);
          return (role==='Balconista' || role===deliveryRole || (role==='Caixa' && (members.length===2 || cycleDay(date)%7<5))) && date<=last && cycleDay(date)%7!==6 && holidays.has(iso) &&
            !person.shiftOverrides?.[iso] &&
            !holidayClosed(iso) && !allStaffWorkDay(date) && !personalRestBlocked(person,date) && !onLeave(person,iso) &&
            !person.markedOff?.has(iso) && !fixedRestOn(person,date) &&
            !(repair && restTeam.includes(person) && reservedRest.has(date) &&
              reservedRest.get(date)!==person);
        });
        const holidayPatterns = flexibleHolidays.reduce((patterns,date) => {
          const reference = person.referenceDays?.[isoDate(date)];
          const prefersRest = reference ? reference==='FH' : person.extraHolidayRest.has(date);
          return patterns.flatMap(pattern => {
            const rest = [...pattern,date];
            return prefersRest ? [rest,pattern] : [pattern,rest];
          });
        },[[]]);
        const individualFits=new Map();
        const savedRegular=editable.map(date=>[date,person.regularRestByDate.get(date)]);
        const savedHoliday=flexibleHolidays.filter(date=>person.extraHolidayRest.has(date));
        const weekEnd=Math.min(last,sunday+6*DAY);
        const filteredPatterns=patterns.filter(pattern=>{
          for (const date of editable) person.regularRestByDate.set(date,pattern.includes(date));
          let fits=false;
          for (const holidayPattern of holidayPatterns) {
            for (const date of flexibleHolidays) {
              if (holidayPattern.includes(date)) person.extraHolidayRest.add(date);
              else person.extraHolidayRest.delete(date);
            }
            const fit=(!avoidSaturdayRest || !offOn(person,saturday)) && !holidayRuns.some(run=>run.some(({date})=>flexibleHolidays.includes(date)) &&
              !run.some(({date,iso,past})=>(past && importedRange && !person.history?.[iso]) || offOn(person,date))) &&
              holidayPairFits(person,weekHolidayPairs,weekEnd) &&
              preservesRestRuns(person,Math.max(first,sunday),weekEnd,undefined,
                person.rebuildCashWeekdays || (affectedWeeks.has(sunday+7*DAY) && !cashOnlyWeeks.has(sunday+7*DAY)) ? weekEnd : last,
                repair ? first : -Infinity);
            individualFits.set(pattern.join(',')+'|'+holidayPattern.join(','),fit);
            fits ||= fit;
          }
          return fits;
        });
        for (const [date,rest] of savedRegular) {
          if (rest===undefined) person.regularRestByDate.delete(date);
          else person.regularRestByDate.set(date,rest);
        }
        for (const date of flexibleHolidays) {
          if (savedHoliday.includes(date)) person.extraHolidayRest.add(date);
          else person.extraHolidayRest.delete(date);
        }
        return {person,patterns:filteredPatterns,flexibleHolidays,holidayPatterns,individualFits,avoidSaturdayRest};
      }).sort((a,b) => a.patterns.length-b.patterns.length);
      // Remove weekly options that conflict with already-placed cashier rests
      // before trying combinations of the seven counter staff.
      const jointWeekday=role==='Balconista' && placedRoles.has('Caixa') && weekDates.some(day=>strictWeekdayCoverage(day.date));
      if (jointWeekday) {
        for (const option of options) {
          const {person,patterns,flexibleHolidays,holidayPatterns,individualFits}=option;
          const saved=editable.map(date=>[date,person.regularRestByDate.get(date)]);
          const savedHoliday=flexibleHolidays.filter(date=>person.extraHolidayRest.has(date));
          option.patterns=patterns.filter(pattern=>{
            for (const date of editable) person.regularRestByDate.set(date,pattern.includes(date));
            let fit=false;
            for (const holidayPattern of holidayPatterns) {
              const key=pattern.join(',')+'|'+holidayPattern.join(',');
              if (!individualFits.get(key)) continue;
              for (const date of flexibleHolidays) {
                if (holidayPattern.includes(date)) person.extraHolidayRest.add(date);
                else person.extraHolidayRest.delete(date);
              }
              if (editable.some(date=>people.some(other=>placedRoles.has(other.role) && reliefRestConflict(person,other,date,mode,people)))) {
                individualFits.set(key,false); continue;
              }
              fit=true;
            }
            return fit;
          });
          for (const [date,rest] of saved) {
            if (rest===undefined) person.regularRestByDate.delete(date);
            else person.regularRestByDate.set(date,rest);
          }
          for (const date of flexibleHolidays) {
            if (savedHoliday.includes(date)) person.extraHolidayRest.add(date);
            else person.extraHolidayRest.delete(date);
          }
        }
        options.sort((a,b)=>a.patterns.length-b.patterns.length);
      }
      if (schedule.weeklyClerkRepair && schedule.weeklyVariant && ['Balconista','Caixa'].includes(role)) {
        // Diversify the first feasible week's pattern when it blocks the next.
        // All candidates have already passed the individual rest constraints.
        for (const option of options) {
          const n=option.patterns.length;
          if (n>1) {
            const offset=(schedule.weeklyVariant+option.person.name.length)%n;
            option.patterns=[...option.patterns.slice(offset),...option.patterns.slice(0,offset)];
          }
        }
      }
      const limited = restrictedGroups(members,schedule.allowClerkCoverRest);
      const weekendRecommendations = new Map(weekDates.flatMap(({date}) => {
        if (role==='Balconista' && clerkSunday(date,mode)) return [[date,sundayClerkCounts(date)]];
        if (!requiredCashShifts(date,mode) && !(role==='Balconista' && clerkRecommendation(date))) return [];
        const preferred = role==='Balconista' ? clerkFallbackCounts(date) : role==='WhatsApp' ? [5,4] : null;
        return preferred ? [[date,preferred]] : [];
      }));
      const maxRecommendationDepth = Math.max(0,...[...weekendRecommendations.values()].map(levels => levels.length));
      let recommendationDepth = 0;
      function coverageFits(working,index) {
        return editable.every(date => {
          if (date>last) return true;
          const iso = isoDate(date);
          if (holidayClosed(iso) || sundayOff(mode,cycleDay(date)) || allStaffWorkDay(date)) return true;
          const staff = [
            ...working.filter(person => roleOnDate(person,iso)===role && !offOn(person,date)),
            ...people.filter(person => person.role!==role && person.shiftOverrides?.[iso] &&
              roleOnDate(person,iso)===role && !offOn(person,date))
          ];
          if (repair && role===deliveryRole && deliveryDayOpen({date})) {
            const internal = people.filter(person => coversRole(person,deliveryRole) && person.role!==deliveryRole)
              .filter(person => !onLeave(person,iso) && (!placedRoles.has(person.role) || !offOn(person,date))).length;
            const external = (schedule.outsourced ?? []).filter(person => !onLeave(person,iso) && !fixedRestOn(person,date) && !person.markedOff?.has(iso)).length;
            if (staff.length+options.length-index+internal+external<(staggeredLunchDay(date) ? 1 : 2)) return false;
          }
          const special = requiredCashShifts(date,mode);
          const left = options.length-index;
          if (!repair && strictSundayCoverage() && role==='Balconista' && clerkSunday(date,mode)) return true;
          const cashRequirement = cashStaffRequirement(date,mode,schedule.cashRelief);
          if (schedule.allowSmallTeamShortage && ['Caixa','Balconista'].includes(role)) return true;
          if (role === 'Caixa' && cashRequirement !== null && (!schedule.allowShortage || cashRequirement===1)) {
            const backups = people.filter(person => person.role !== 'Caixa' && coversRole(person,'Caixa'));
            if (backups.length) {
              if (left) return true;
              const availableBackups = backups.filter(person => repair || !offOn(person,date));
              return allowedCashTargets(cashRequirement,allowTwoCash).some(target =>
                cashReliefMatches([...staff,...availableBackups],people,{iso},target,matches => {
                  if (!repair) return true;
                  const substitutes = [...matches.keys()];
                  return substitutes.every(person => {
                    const homeAvailable = people.filter(other => other.role===person.role &&
                      !onLeave(other,iso) && (repair || !offOn(other,date))).length;
                    const {minimum} = roleStaffBounds(person.role,date,mode,homeAvailable);
                    return homeAvailable-substitutes.filter(other => other.role===person.role).length>=minimum;
                  });
                })
              );
            }
            return allowedCashTargets(cashRequirement,allowTwoCash).some(n =>
              staff.length<=n && staff.length+left>=n && (n===1 || pinnedShiftsFit(staff,iso,counterShiftTargets(n)))
            );
          }
          const bounds = roleStaffBounds(role,date,mode,members.length);
          const {limit} = bounds;
          const minimum = schedule.allowShortage && role==='Balconista' && !clerkSunday(date,mode) && !strictSaturdayCoverage(date) && !strictWeekdayCoverage(date) ? 0 : bounds.minimum;
          // Caixa relief staff cannot simultaneously count toward the minimum at the counter.
          if (role==='Balconista' && placedRoles.has('Caixa') && schedule.cashRelief &&
              (strictWeekdayCoverage(date) || strictSaturdayCoverage(date) || (strictSundayCoverage() && clerkSunday(date,mode)))) {
            const cashierCount=people.filter(person=>roleOnDate(person,iso)==='Caixa' && !offOn(person,date)).length;
            const needed=Math.max(0,(staggeredLunchDay(date)?1:2)-cashierCount);
            const future=options.slice(index).filter(({person,patterns})=>!onLeave(person,iso) && !pendingRestOn(person,iso) &&
              !person.markedOff?.has(iso) && roleOnDate(person,iso)==='Balconista' && patterns.some(pattern=>!pattern.includes(date)));
            const forced=future.filter(({patterns,flexibleHolidays})=>
              !flexibleHolidays.includes(date) && patterns.every(pattern=>!pattern.includes(date)));
            if (staff.length+future.length<minimum+needed || staff.length+forced.length>limit+needed) return false;
          }
          const possibleTransfers = (repair || strictSundayCoverage()) && (cashRequirement !== null || (role==='Balconista' && (clerkSunday(date,mode) || strictSaturdayCoverage(date))))
            ? staff.filter(person => person.role !== 'Caixa' && coversRole(person,'Caixa') &&
              (cashRequirement !== null || people.some(cashier => cashier.role==='Caixa' && offOn(cashier,date) &&
                reliefCoversShift(person,cashier,people)))).length : 0;
          const forcedSundayWorkers=role==='Balconista' && strictSundayCoverage() && clerkSunday(date,mode)
            ? options.slice(index).filter(({person,patterns})=>patterns.length &&
              patterns.every(pattern=>!pattern.includes(date)) && roleOnDate(person,iso)===role && !onLeave(person,iso)).length : 0;
          const possibleFutureTransfers=forcedSundayWorkers ? options.slice(index).filter(({person,patterns})=>
            coversRole(person,'Caixa') && !onLeave(person,iso) && patterns.some(pattern=>!pattern.includes(date))).length : 0;
          if (staff.length+forcedSundayWorkers-possibleTransfers-possibleFutureTransfers>limit ||
              (role!==deliveryRole && staff.length+left<minimum)) return false;
          const preferred = weekendRecommendations.get(date);
          if (preferred && recommendationDepth<preferred.length &&
              !preferred.slice(0,recommendationDepth+1).some(total =>
                total>=staff.length-possibleTransfers && total<=staff.length+left &&
                (continuousRoleDay(date,role) || (role==='Balconista' && total===1) ||
                  pinnedShiftsFit(staff,iso,role==='Balconista' ? clerkTargetsForDate(date,total) : whatsappShiftTargets(total))))) return false;
          if (left || possibleTransfers || continuousRoleDay(date,role) || (schedule.allowShortage && role!=='WhatsApp')) return true;
          const targets = role==='WhatsApp' ? whatsappShiftTargets(staff.length)
            : (special || clerkRecommendation(date)) && role==='Balconista' && !(staff.length===1 && clerkRecommendation(date)) ? clerkTargetsForDate(date,staff.length)
              : role==='Caixa' && staff.length>=2 && staff.length<=4 ? counterShiftTargets(staff.length) : undefined;
          return pinnedShiftsFit(staff,iso,targets);
        });
      }
      // Preserve enough places for the people who must work the next reduced
      // Sunday after resting on the previous two. Avoid a dead end next week.
      function nextReducedSundayFits() {
        const next=sunday+7*DAY, previous=sunday-7*DAY;
        if (!moveSunday || next>last || !reducedSundayRestPair(sunday,next) ||
            !reducedSundayRestPair(previous,sunday)) return true;
        const forced=members.filter(person=>(previous>=first || person.history?.[isoDate(previous)]) &&
          reducedSundayTripleApplies(person,previous,sunday,next,mode) && offOn(person,previous) && offOn(person,sunday));
        if (role==='Caixa') return forced.length<=(cashStaffRequirement(next,mode,schedule.cashRelief) ?? members.length);
        if (role==='Balconista') {
          const cap=sundayClerkCounts(next)[0];
          const cashCap=cashStaffRequirement(next,mode,schedule.cashRelief) ?? 0;
          const extra=forced.filter(person=>coversRole(person,'Caixa')).length;
          return forced.length<=cap+Math.min(cashCap,extra);
        }
        return true;
      }
      const assigned = [];
      const failedWeekdayStates=new Set();
      function place(index,allowHolidayChanges) {
        let memoKey;
        // With standard unpinned shifts, the remaining search depends on the
        // daily headcounts and regular rest counts of the home-shift groups.
        if (jointWeekday && members.every(p=>!p.shiftOverrides || !Object.keys(p.shiftOverrides).length) &&
            members.every(p=>!p.blockedShifts?.length && p.shift!==exceptionalShift && !p.roleOverrides)) {
          memoKey=[recommendationDepth,index,...editable.flatMap(date=>[
            assigned.filter(p=>!offOn(p,date)).length,
            ...limited.map(group=>assigned.filter(p=>group.members.includes(p) && regularOffOn(p,date)).length),
            ...assigned.filter(p=>p.reliefRole).map(p=>Number(offOn(p,date)))
          ])].join(',');
          if (failedWeekdayStates.has(memoKey)) return false;
        }
        if (index===options.length) {
          if (!nextReducedSundayFits()) return false;
          if (preferSaturdayRest && !members.some(person =>
            !onLeave(person,isoDate(saturday)) && regularOffOn(person,saturday))) return false;
          if (!repair) return true;
          if (!schedule.allowSmallTeamShortage && moveSunday && role==='Balconista' && placedRoles.has('Caixa')) {
            const trial = {...schedule,dates:weekDates.filter(day => day.label==='Dom')};
            trial.dailyShifts = assignDailyShifts(trial);
            applyReliefCoverage(trial);
            if (ensureHourlyCoverage(trial) || sundayClerkConflict(trial)) return false;
          }
          if (!schedule.allowSmallTeamShortage && ['Caixa','Balconista'].includes(role) && !people.some(person => coversRole(person,role))) {
            const trial = {...schedule,people:members,dates:weekDates};
            trial.dailyShifts = assignDailyShifts(trial);
            if (ensureHourlyRoleCoverage(trial,role)) return false;
          }
          if (independentDelivery && role===deliveryRole) {
            const trial = independentDeliveryTrial(schedule,weekDates.at(-1).date);
            if (deliveryCoverageConflict(trial,weekDates)) return false;
          }
          placedRoles.add(role);
          const fit = placeRole(roleIndex+1);
          placedRoles.delete(role);
          return fit;
        }
        const {person,patterns,flexibleHolidays,holidayPatterns,individualFits,avoidSaturdayRest} = options[index];
        const previousHolidayRest = flexibleHolidays.filter(date => person.extraHolidayRest.has(date));
        for (const pattern of patterns) {
          for (const date of editable) person.regularRestByDate.set(date,pattern.includes(date));
          if (moveSunday && editable.includes(sunday) && !fixedRestOverridesSunday(person)) {
            const max = person.flexThirdSunday ? 3 : person.flexSunday || person.role==='Caixa' || coversRole(person,'Caixa') ? 2 : 1;
            const known = date => date<=(schedule.weeklyClerkRepair ? sunday : last) && (date>=first || person.history?.[isoDate(date)]) &&
              !holidayClosed(isoDate(date)) && !onLeave(person,isoDate(date));
            const works = date => known(date) && !offOn(person,date);
            if (max===1 && known(sunday) && [sunday-7*DAY,sunday+7*DAY].some(date =>
              known(date) && Boolean(regularOffOn(person,date))===Boolean(regularOffOn(person,sunday)) &&
              !(regularOffOn(person,sunday) && sundayRestPairException(person,date,sunday)))) continue;
            if (Array.from({length:max+1},(_,offset) => sunday-offset*7*DAY).some(start =>
              Array.from({length:max+1},(_,index) => start+index*7*DAY).every(works))) continue;
          }
          const groupsFit = limited.every(group => editable.every(date =>
            sundayOff(mode,cycleDay(date)) || holidayClosed(isoDate(date)) ||
            (role==='Balconista' && reducedClerkCountForDate(date)) ||
            (role==='Caixa' && (staggeredLunchDay(date) || schedule.allowSmallTeamShortage)) ||
            [...assigned,person].filter(worker => group.members.includes(worker) && regularOffOn(worker,date)).length<=groupRestCapacity(group,people,date)
          ));
          if (!groupsFit) continue;
          for (const holidayPattern of allowHolidayChanges ? holidayPatterns : [previousHolidayRest]) {
            for (const date of flexibleHolidays) {
              if (holidayPattern.includes(date)) person.extraHolidayRest.add(date);
              else person.extraHolidayRest.delete(date);
            }
            if (repair && restTeam.includes(person) && weekDates.some(({date,iso}) =>
              smallTeamRestLimitApplies(date) && !onLeave(person,iso) && offOn(person,date) &&
              ((reservedRest.has(date) && reservedRest.get(date)!==person) ||
                restTeam.some(other => other!==person && (placedRoles.has(other.role) || assigned.includes(other)) &&
                  !onLeave(other,iso) && offOn(other,date))))) continue;
            if (role==='Caixa' && !schedule.allowSmallTeamShortage && editable.some(date => date<=last && cashRestLimitApplies(date) &&
              !onLeave(person,isoDate(date)) && offOn(person,date) &&
              assigned.some(worker => !onLeave(worker,isoDate(date)) && offOn(worker,date)))) continue;
            const individualKey=pattern.join(',')+'|'+holidayPattern.join(',');
            if (!individualFits.has(individualKey)) {
              const weekEnd=Math.min(last,sunday+6*DAY);
              individualFits.set(individualKey,
                (!avoidSaturdayRest || !offOn(person,saturday)) && !holidayRuns.some(run => run.some(({date}) => flexibleHolidays.includes(date)) &&
                  !run.some(({date,iso,past}) => (past && importedRange && !person.history?.[iso]) || offOn(person,date))) &&
                holidayPairFits(person,weekHolidayPairs,weekEnd) &&
                preservesRestRuns(person,Math.max(first,sunday),weekEnd,undefined,
                  person.rebuildCashWeekdays || (affectedWeeks.has(sunday+7*DAY) && !cashOnlyWeeks.has(sunday+7*DAY)) ? weekEnd : last,repair ? first : -Infinity));
            }
            if (!individualFits.get(individualKey)) continue;
            if (editable.some(date => people.some(other =>
              (!repair || placedRoles.has(other.role) || assigned.includes(other)) &&
              reliefRestConflict(person,other,date,mode,people)))) continue;
            assigned.push(person);
            if (coverageFits(assigned,index+1) && place(index+1,allowHolidayChanges)) return true;
            assigned.pop();
          }
        }
        for (const date of editable) person.regularRestByDate.delete(date);
        for (const date of flexibleHolidays) {
          if (previousHolidayRest.includes(date)) person.extraHolidayRest.add(date);
          else person.extraHolidayRest.delete(date);
        }
        if (memoKey) failedWeekdayStates.add(memoKey);
        return false;
      }
      // Fast bitmask search for standard counter staff sharing two cashiers.
      // Use the same individual holiday/rest checks, then validate each complete
      // candidate with the regular coverage/shift planner.
      function fastJointPlace() {
        const n=editable.length, variants=[];
        const staffCount=members.length;
        const bounds=editable.map(date=>{
          if (date>last || holidayClosed(isoDate(date)) || sundayOff(mode,cycleDay(date))) return [0,staffCount];
          const day=isoDate(date);
          const missing=Math.max(0,(staggeredLunchDay(date)?1:2)-people.filter(p=>roleOnDate(p,day)==='Caixa' && !offOn(p,date)).length);
          const range=roleStaffBounds(role,date,mode,staffCount);
          const counts=weekendRecommendations.get(date);
          const valid=counts ? counts.slice(0,Math.min(counts.length,recommendationDepth+1)) : null;
          return [Math.max(0,staffCount-missing-(valid ? Math.max(...valid) : range.limit)),
            Math.min(staffCount,staffCount-missing-(valid ? Math.min(...valid) : range.minimum))];
        });
        const caps=limited.map(group=>editable.map(date=>reducedClerkCountForDate(date)?group.members.length:groupRestCapacity(group,people,date)));
        const groupFor=options.map(({person})=>limited.findIndex(group=>group.members.includes(person)));
        const saved=options.map(({person,flexibleHolidays})=>({
          regular:editable.map(date=>[date,person.regularRestByDate.get(date)]),
          holiday:flexibleHolidays.filter(date=>person.extraHolidayRest.has(date))
        }));
        function restore(i) {
          const {person,flexibleHolidays}=options[i];
          for (const [date,rest] of saved[i].regular) {
            if (rest===undefined) person.regularRestByDate.delete(date); else person.regularRestByDate.set(date,rest);
          }
          for (const date of flexibleHolidays) {
            if (saved[i].holiday.includes(date)) person.extraHolidayRest.add(date); else person.extraHolidayRest.delete(date);
          }
        }
        function set(i,v) {
          const {person,flexibleHolidays}=options[i];
          for (const date of editable) person.regularRestByDate.set(date,v.pattern.includes(date));
          for (const date of flexibleHolidays) {
            if (v.holiday.includes(date)) person.extraHolidayRest.add(date); else person.extraHolidayRest.delete(date);
          }
        }
        for (const [i,o] of options.entries()) {
          const {person,patterns,holidayPatterns,individualFits}=o;
          const choices=[];
          for (const pattern of patterns) for (const holiday of holidayPatterns) {
            if (!individualFits.get(pattern.join(',')+'|'+holiday.join(','))) continue;
            const v={pattern,holiday}; set(i,v);
            if (moveSunday && editable.includes(sunday) && !fixedRestOverridesSunday(person)) {
              const max=person.flexThirdSunday ? 3 : person.flexSunday || coversRole(person,'Caixa') ? 2 : 1;
              const known=date=>date<=(schedule.weeklyClerkRepair ? sunday : last) && (date>=first || person.history?.[isoDate(date)]) && !holidayClosed(isoDate(date)) && !onLeave(person,isoDate(date));
              if (max===1 && known(sunday) && [sunday-7*DAY,sunday+7*DAY].some(date=>known(date) &&
                  Boolean(regularOffOn(person,date))===Boolean(regularOffOn(person,sunday)) &&
                  !(regularOffOn(person,sunday) && sundayRestPairException(person,date,sunday)))) continue;
              if (Array.from({length:max+1},(_,offset)=>sunday-offset*7*DAY).some(start=>
                Array.from({length:max+1},(_,j)=>start+j*7*DAY).every(date=>known(date)&&!offOn(person,date)))) continue;
            }
            v.rest=editable.map(date=>Number(offOn(person,date)));
            v.regular=editable.map(date=>Number(regularOffOn(person,date)));
            choices.push(v);
          }
          restore(i);
          if (!choices.length) return false;
          variants.push(choices);
        }
        const rest=Array(n).fill(0), groupRest=limited.map(()=>Array(n).fill(0));
        const futureMin=Array.from({length:options.length+1},()=>Array(n).fill(0));
        const futureMax=Array.from({length:options.length+1},()=>Array(n).fill(0));
        for(let i=options.length-1;i>=0;i--) for(let d=0;d<n;d++){
          futureMin[i][d]=futureMin[i+1][d]+Math.min(...variants[i].map(v=>v.rest[d]));
          futureMax[i][d]=futureMax[i+1][d]+Math.max(...variants[i].map(v=>v.rest[d]));
        }
        const memo=new Set(),chosen=[];
        function visit(i) {
          if (rest.some((count,d)=>count+futureMin[i][d]>bounds[d][1] || count+futureMax[i][d]<bounds[d][0])) return false;
          if (i===options.length) {
            for(let j=0;j<i;j++) set(j,chosen[j]);
            const fit=place(i,true);
            if (!fit) for(let j=0;j<i;j++) restore(j);
            return fit;
          }
          const g=groupFor[i];
          const key=i+':'+rest.join('')+'/'+groupRest.map(a=>a.join('')).join('/');
          if (memo.has(key)) return false;
          for(const v of variants[i]){
            if(g>=0 && v.regular.some((off,d)=>off && groupRest[g][d]>=caps[g][d])) continue;
            if(v.rest.some((off,d)=>off && rest[d]>=bounds[d][1])) continue;
            for(let d=0;d<n;d++){rest[d]+=v.rest[d];if(g>=0)groupRest[g][d]+=v.regular[d];}
            chosen.push(v);
            if(visit(i+1)) return true;
            chosen.pop();
            for(let d=0;d<n;d++){rest[d]-=v.rest[d];if(g>=0)groupRest[g][d]-=v.regular[d];}
          }
          memo.add(key); return false;
        }
        return visit(0);
      }
      const fastJoint=jointWeekday && restTeam.length===0 && (people.filter(p=>p.role==='Caixa').length===2 || schedule.weeklyClerkRepair) &&
        members.every(p=>!p.blockedShifts?.length && !p.roleOverrides && !editable.some(date=>p.shiftOverrides?.[isoDate(date)]) &&
          shifts.slice(0,3).includes(p.shift) && (!p.reliefRole || p.reliefRole==='Caixa'));
      const canMoveHoliday = !repair && options.some(option => option.flexibleHolidays.length);
      const hasReference = options.some(({person}) => editable.some(date => person.referenceDays?.[isoDate(date)]));
      for (;recommendationDepth<=maxRecommendationDepth;recommendationDepth++) {
        if (fastJoint ? fastJointPlace() : (place(0,repair || hasReference) || (canMoveHoliday && !hasReference && place(0,true)))) return repair || placeRole(roleIndex+1);
        if (preferSaturdayRest) {
          preferSaturdayRest = false;
          if (fastJoint ? fastJointPlace() : (place(0,repair || hasReference) || (canMoveHoliday && !hasReference && place(0,true)))) return repair || placeRole(roleIndex+1);
        }
      }
      if (repair) return false;
      const message = 'Não foi possível manter duas folgas regulares para '+role+' na semana de '+formatDate(isoDate(sunday))+' sem conflitar com o feriado ou a cobertura.';
      if (role === 'Caixa') throw new CashCoverageError(message);
      if (role === 'Balconista') throw new CoverageError(message);
      throw Error(message);
    }
    if (!placeRole(0)) throw repairWeeks.get(sunday);
  }
}
function cashRestConflictError(day) {
  return new CashCoverageError('Em '+formatDate(day.iso,true)+', mais de um caixa ficaria de folga. Só um caixa pode folgar por dia de expediente.');
}
function cashRestLimitApplies(date) {
  return !staggeredLunchDay(date) && !effectiveBusinessHours(cycleDay(date)%7,date).closed;
}
function planCompensations(schedule) {
  const {start,end,people,mode} = schedule;
  const restTeam = limitedRestTeam(people);
  const groupsByPerson = new Map();
  for (const group of restrictedGroups(people,schedule.allowClerkCoverRest)) {
    for (const person of group.members) groupsByPerson.set(person,group);
  }
  schedule.holidays = new Set(holidaysInRange(start,end));
  schedule.pendingCompensations = [];
  for (const person of people) person.compensations = new Map();

  for (const holiday of [...holidays].sort()) {
    if (holiday > end) break;
    const worked = Date.parse(holiday+'T00:00:00Z');
    const deadline = worked + 30*DAY;
    for (const person of people) {
      const past = person.history?.[holiday];
      if (holiday < start) {
        if (past !== 'T' || Object.values(person.history ?? {}).includes('FC:'+holiday)) continue;
      }
      if (offOn(person,worked)) continue;
      const group = groupsByPerson.get(person);
      let assigned;
      let bestCost = Infinity;
      const firstDate = Math.max(worked+DAY,Date.parse(start));
      const lastDate = Math.min(deadline,Date.parse(end));
      for (let date=firstDate; date<=lastDate; date+=DAY) {
        if (person.shiftOverrides?.[isoDate(date)] || holidays.has(isoDate(date)) || allStaffWorkDay(date) || personalRestBlocked(person,date) || offOn(person,date) || (person.role === 'Caixa' && requiredCashShifts(date,mode))) continue;
        if (restTeam.includes(person) && smallTeamRestLimitApplies(date) &&
            restTeam.some(other => other!==person && !onLeave(other,isoDate(date)) && offOn(other,date))) continue;
        if (person.role === 'Caixa') {
          const remaining = people.filter(other => other !== person && other.role === 'Caixa' && !offOn(other,date));
          if (remaining.length>=2 && remaining.length<=4 && !counterShiftsFit(remaining,isoDate(date))) continue;
        }
        if (person.role==='Balconista' && clerkRecommendation(date)) continue;
        if (person.role === 'Balconista' && requiredCashShifts(date,mode)) {
          const remaining = people.filter(other => other !== person && other.role === 'Balconista' && !offOn(other,date));
          if (!counterShiftsFit(remaining,isoDate(date))) continue;
        }
        let whatsappPenalty = 0;
        if (person.role === 'WhatsApp') {
          const remaining = people.filter(other => other !== person && other.role === 'WhatsApp' && !offOn(other,date));
          if (remaining.length < 4 || !pinnedShiftsFit(remaining,isoDate(date),whatsappShiftTargets(remaining.length))) continue;
          if (remaining.length === 4) whatsappPenalty = 50;
        }
        const cashGroup = group?.label==='Caixa';
        const alreadyOff = group?.members.filter(other =>
          offOn(other,date) && (!cashGroup || !onLeave(other,isoDate(date)))
        ).length ?? 0;
        const reducedClerkDay = person.role==='Balconista' && reducedClerkCountForDate(date);
        if (group && alreadyOff>=groupRestCapacity(group,people,date) && !reducedClerkDay && (!cashGroup || cashRestLimitApplies(date))) continue;
        if (people.some(other => reliefPair(person,other,people) && !onLeave(other,isoDate(date)) && offOn(other,date))) continue;
        if (cycleDay(date)%7>=5 && [date-7*DAY,date+7*DAY].some(other=>
          (other>=Date.parse(start) && other<=Date.parse(end) || person.history?.[isoDate(other)]) &&
          weekendRestPairApplies(person,Math.min(date,other),Math.max(date,other),mode) && offOn(person,other))) continue;
        if (!preservesRestRuns(person,date,date,date)) continue;
        if (['Caixa','Balconista'].some(role => person.role===role || coversRole(person,role))) {
          const day = {date,iso:isoDate(date),label:weekdays[cycleDay(date)%7]};
          const trial = {...schedule,dates:[day]};
          person.compensations.set(date,holiday);
          try {
            trial.dailyShifts = assignDailyShifts(trial);
            applyReliefCoverage(trial);
            clerkRestCoverageConflict(trial);
            if (ensureHourlyCoverage(trial) || cashCoverageConflict(trial) || clerkRestCoverageConflict(trial) || sundayClerkConflict(trial)) continue;
          } finally {
            person.compensations.delete(date);
          }
        }

        if ((person.role===deliveryRole || coversRole(person,deliveryRole)) && isoDate(date)<=end &&
            deliveryDayOpen({date})) {
          const affectedDates = schedule.dates.filter(day => day.date>=date);
          const tryDelivery = hasDeliveryRelief(people) ? deliveryCoverageTrial : independentDeliveryTrial;
          const baseline = tryDelivery(schedule,affectedDates.at(-1).date);
          const previouslyCovered = affectedDates.filter(day =>
            day.date===date || !deliveryCoverageConflict(baseline,[day]));
          person.compensations.set(date,holiday);
          const trial = tryDelivery(schedule,affectedDates.at(-1).date);
          const losesCoverage = Boolean(deliveryCoverageConflict(trial,previouslyCovered));
          person.compensations.delete(date);
          if (losesCoverage) continue;
        }

        const coverage = people.reduce((sum,other) => {
          if (!offOn(other,date)) return sum;
          const sameShift = person.shift === other.shift;
          const sameRole = person.role === other.role;
          return sum + 1 + 2*Number(sameShift) + 2*Number(sameRole) + 3*Number(sameShift && sameRole);
        },0);
        const reference = person.referenceDays?.[isoDate(date)];
        const referenceCost = reference==='FC:'+holiday ? -1000 : reference==='T' ? 1000 : 0;
        const firstRest = coverage===0 && preferFirstRest(cycleDay(date)%7) ? -1 : 0;
        const cost = referenceCost + coverage + firstRest + 100*alreadyOff + whatsappPenalty;
        if (cost < bestCost) {
          assigned = date;
          bestCost = cost;
        }
      }
      if (assigned !== undefined) {
        person.compensations.set(assigned,holiday);
      } else {
        const due = isoDate(deadline);
        schedule.pendingCompensations.push({name:person.name,holiday,due,expired:due<=end});
      }
    }
  }
}
function buildDates(start,end) {
  const first = Date.parse(start+'T00:00:00Z');
  const last = Date.parse(end+'T00:00:00Z');
  if (!Number.isFinite(first) || !Number.isFinite(last)) throw Error('Selecione as datas de início e fim.');
  if (last < first) throw Error('A data final deve ser igual ou posterior à data inicial.');
  return Array.from({length:(last-first)/DAY+1}, (_,i) => {
    const date = first + i*DAY;
    const cycle = cycleDay(date);
    const iso = isoDate(date);
    return {iso, date, label:weekdays[cycle%7], heading:formatDate(iso,true)};
  });
}
function formatDate(iso, shortYear = false) {
  const [year,month,day] = iso.split('-');
  return day+'/'+month+'/'+(shortYear ? year.slice(-2) : year);
}
function shiftHoursKey(shift,role) {
  if (role===pharmacistRole) return pharmacistRole;
  return role && (shift===shifts[2] || (role==='Caixa' && shifts.slice(0,2).includes(shift)) ||
    ([deliveryRole,generalServicesRole].includes(role) && shifts.slice(0,3).includes(shift)))
    ? shift+' — '+role : shift;
}
function shiftHoursConfig(shift,role) {
  const saved = role===pharmacistRole
    ? shiftHours[pharmacistRole] ??
      shifts.slice(0,3).map(item => shiftHours[item+' — '+pharmacistRole]).find(Boolean) ??
      shiftHours[shifts[0]] ?? shiftHours[shifts[2]]
    : shiftHours[shiftHoursKey(shift,role)] ?? shiftHours[shift] ?? (shift===shifts[3] ? shiftHours[shifts[0]] : undefined);
  const config = Array.isArray(saved) ? {periods:saved} : saved ?? {periods:[]};
  if ((shift !== shifts[2] && role!==pharmacistRole) || config.periods.length !== 2) return config;
  const [[start,firstEnd],[secondStart,end]] = config.periods;
  const lunch = config.lunch ?? (firstEnd===secondStart ? null : [firstEnd,secondStart]);
  return {periods:[[start,end]],lunch};
}
function clockTime(minutes) {
  const time = (minutes+1440)%1440;
  return String(Math.floor(time/60)).padStart(2,'0')+':'+String(time%60).padStart(2,'0');
}
function reducedDayLunch(schedule,person,date) {
  if (!schedule || !person) return ['12:00','13:00'];
  const roleOf = worker => coverageFor(schedule,worker,date)?.role ?? worker.role;
  const staff = schedule.people.filter(worker => !offOn(worker,date)).sort((a,b) =>
    roleOf(a).localeCompare(roleOf(b),'pt-BR') || a.name.localeCompare(b.name,'pt-BR'));
  const index = Math.max(0,staff.indexOf(person));
  const step = staff.length>1 ? Math.min(60,Math.floor(216/(staff.length-1))) : 60;
  const first = Math.min(720,Math.round(672-(staff.length-1)*step/2));
  const leave = first+index*step;
  return [clockTime(leave),clockTime(leave+60)];
}
function shiftDayTiming(shift,date,role,schedule,person) {
  if (role===generalServicesRole && date!==undefined && cycleDay(date)%7===5 &&
      !effectiveBusinessHours(5,date).closed) {
    return {...shiftPreset('07:00','12:00','13:00','16:24'),adjusted:false,shortfall:0};
  }
  if (staggeredLunchDay(date)) {
    return {periods:[['07:00','16:24']],lunch:reducedDayLunch(schedule,person,date),adjusted:true,shortfall:0};
  }
  const {periods,lunch} = shiftHoursConfig(shift,role);
  const unchanged = {periods,lunch,adjusted:false,shortfall:0};
  if (date === undefined) return unchanged;
  const weekday = cycleDay(date)%7;
  const opening = effectiveBusinessHours(weekday,date);
  if (opening.closed) return unchanged;
  const openingTime = minutesOfDay(opening.open);
  const closingTime = minutesOfDay(opening.close);
  const closing = closingTime>openingTime ? closingTime : closingTime+1440;
  if (!lunch || periods.length!==1) return unchanged;
  const [start,end] = periods[0].map(minutesOfDay);
  const offset = time => (minutesOfDay(time)-start+1440)%1440;
  const firstBlock = offset(lunch[0]);
  const interval = offset(lunch[1])-firstBlock;
  const work = (end-start+1440)%1440-interval;
  if (work!==504 || interval<60 || interval>120) return unchanged;
  const duration = Math.min(interval,closing-openingTime-work);
  if (duration<60) return {periods:[],lunch:null,adjusted:true,shortfall:0};
  const latestStart = closing-work-duration;
  const from = role==='Balconista' && shift===shifts[1]
    ? latestStart : Math.max(openingTime,Math.min(start,latestStart));
  const to = from+work+duration;
  if (from===start && duration===interval) return unchanged;
  return {periods:[[clockTime(from),clockTime(to)]],
    lunch:[clockTime(from+firstBlock),clockTime(from+firstBlock+duration)],adjusted:true,shortfall:0};
}
function workIntervals({periods,lunch}) {
  if (!periods.length) return [];
  const origin = minutesOfDay(periods[0][0]);
  const offset = time => (minutesOfDay(time)-origin+1440)%1440;
  const blocks = periods.map(([start,end]) => [offset(start),offset(end)]);
  if (!lunch) return blocks.map(([from,to]) => [origin+from,origin+to]);
  const [leave,back] = lunch.map(offset);
  return blocks.flatMap(([from,to]) => [[from,Math.min(to,leave)],[Math.max(from,back),to]])
    .filter(([from,to]) => to>from).map(([from,to]) => [origin+from,origin+to]);
}
// Keep the configured exceptional timetable; classify by the actual opening hour only for display and counts.
function classifiedShift(shift,date,role,schedule,person,timing) {
  if (role===pharmacistRole) return pharmacistRole;
  if (shift!==exceptionalShift) return shift;
  const actual = timing ?? shiftDayTiming(shift,date,role,schedule,person);
  return workIntervals(actual)[0]?.[0]===420 ? shifts[0] : shift;
}
function shiftHoursLabel(shift,date,role,schedule,person) {
  const timing = shiftDayTiming(shift,date,role,schedule,person);
  if (!timing.periods.length) return timing.adjusted ? 'Sem horário antes do fechamento' : '';
  const work = workIntervals(timing);
  return work.length ? work.map(([start,end]) => clockTime(start)+' às '+clockTime(end)).join(' / ') : 'Sem período de trabalho';
}
function shiftAdjustmentNote(timing) {
  if (!timing.adjusted) return '';
  if (!timing.shortfall) return timing.noLunch ? 'Intervalo de almoço zerado' : '';
  const hours = Math.floor(timing.shortfall/60);
  const minutes = timing.shortfall%60;
  const difference = [hours ? hours+' h' : '',minutes ? minutes+' min' : ''].filter(Boolean).join(' ');
  return (timing.noLunch ? 'Intervalo zerado · ' : '')+'Faltam '+difference+' para completar a jornada';
}
function validateLunch(lunch,start,end) {
  const [leave,back] = lunch;
  if (!leave && !back) return null;
  if (!leave || !back) throw Error('Preencha a saída e a volta do almoço.');
  if (!start || !end) throw Error('Defina o horário de trabalho ou de funcionamento antes do almoço.');
  const offset = time => {
    const minutes = value => {
      const [hours,mins] = value.split(':').map(Number);
      return hours*60+mins;
    };
    return (minutes(time)-minutes(start)+1440)%1440;
  };
  if (offset(leave) >= offset(back) || offset(back) > offset(end)) {
    throw Error('O almoço deve começar antes da volta e ficar dentro do horário definido.');
  }
  return lunch;
}
function validateShiftHours(start,end) {
  if (!start && !end) return [];
  if (!start || !end || start === end) {
    throw Error('Preencha entrada e saída com horários diferentes.');
  }
  return [[start,end]];
}
function setupShiftHours() {
  const toggle = byId('toggle-shift-hours');
  const panel = byId('shift-hours-panel');
  const select = byId('shift-hours-select');
  const inputs = ['shift-start','shift-end','shift-lunch-start','shift-lunch-end'].map(byId);
  const status = byId('shift-hours-status');
  const options = new Map([
    ...[...shifts.slice(0,2),exceptionalShift].map(shift => [shift,{shift}]),
    ...shifts.slice(0,2).map(shift => [shiftHoursKey(shift,'Caixa'),{shift,role:'Caixa'}]),
    ...teamRoles.filter(([role]) => role!==pharmacistRole && role!==deliveryRole && role!==outsourcedDeliveryRole)
      .map(([role]) => [shiftHoursKey(shifts[2],role),{shift:shifts[2],role}]),
    ...shifts.slice(0,2).map(shift => [shiftHoursKey(shift,generalServicesRole),{shift,role:generalServicesRole}]),
    [pharmacistRole,{role:pharmacistRole}],
    ...shifts.slice(0,3).map(shift => [shiftHoursKey(shift,deliveryRole),{shift,role:deliveryRole}])
  ]);
  for (const [key,{role,shift}] of options) {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = role===deliveryRole ? deliveryRole+' · '+shift : key;
    select.append(option);
  }
  function loadHours() {
    const {shift,role} = options.get(select.value);
    const {periods,lunch} = shiftHoursConfig(shift,role);
    const [[start,end] = []] = periods;
    const values = [start,end,...(lunch ?? [])];
    inputs.forEach((input,i) => { input.value = values[i] ?? ''; });
    status.textContent = '';
  }
  select.onchange = loadHours;
  toggle.onclick = () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
    if (!panel.hidden) select.focus();
  };
  byId('save-shift-hours').onclick = () => {
    const [start,end,leave,back] = inputs.map(input => input.value);
    let periods,lunch;
    try {
      periods = validateShiftHours(start,end);
      lunch = validateLunch([leave,back],start,end);
      if (!periods.length || !lunch) throw Error('Preencha a entrada, o almoço e a saída.');
      const offset = time => (minutesOfDay(time)-minutesOfDay(start)+1440)%1440;
      const first = offset(leave);
      const interval = offset(back)-first;
      const second = offset(end)-offset(back);
      if (first<=0 || second<=0 || interval<60 || interval>120 || first+second!==504 || Math.max(first,second)>360) {
        throw Error('Defina 8h24 de trabalho, almoço entre 1h e 2h e até 6h por bloco.');
      }
    } catch (error) {
      status.textContent = error.message;
      return;
    }
    shiftHours[select.value] = {periods,lunch};
    try {
      localStorage.setItem(tabStorageKey(shiftHoursStorage),JSON.stringify(shiftHours));
      status.textContent = periods.length ? 'Horário salvo.' : 'Horário removido.';
    } catch {
      status.textContent = 'Horário aplicado nesta sessão.';
    }
    markSchedulePending();
  };
  loadHours();
}
function effectiveBusinessHours(weekday,date) {
  if (date !== undefined && closedHolidayDays.has(isoDate(date)) && holidays.has(isoDate(date))) return {closed:true};
  const holidayHours = date !== undefined && holidays.has(isoDate(date)) ? businessHours[7] : null;
  return holidayHours ?? businessHours[weekday] ?? defaultBusinessDay;
}
function businessHoursLabel(date) {
  const hours = effectiveBusinessHours(cycleDay(date)%7,date);
  return hours.closed ? 'Fechado' : hours.open+' às '+hours.close;
}
function readBusinessDay(day,closed,open,close) {
  if (closed) return {closed:true};
  if (day === 'Feriado' && !open && !close) return null;
  if (!open || !close || open === close) {
    throw Error(day+' — informe horários diferentes para abertura e fechamento.');
  }
  return {open,close};
}
function setupBusinessHours() {
  const toggle = byId('toggle-business-hours');
  const panel = byId('business-hours-panel');
  const week = byId('business-week');
  const status = byId('business-hours-status');
  const days = [...weekdayNames,'Feriado'].map((day,i) => {
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'business-day';
    fieldset.innerHTML = '<legend></legend><label class="closed-day"><input type="checkbox">Fechado</label><div class="time-pair"><label>Abertura<input type="time"></label><label>Fechamento<input type="time"></label></div>';
    fieldset.querySelector('legend').textContent = day;
    const [closed,open,close] = fieldset.querySelectorAll('input');
    const saved = businessHours[i];
    closed.checked = saved?.closed === true;
    const holiday = day === 'Feriado';
    open.value = saved?.open ?? (holiday ? '' : defaultBusinessDay.open);
    close.value = saved?.close ?? (holiday ? '' : defaultBusinessDay.close);
    if (holiday) {
      const hint = document.createElement('p');
      hint.className = 'small';
      hint.textContent = 'Com os campos vazios, vale o horário do dia da semana.';
      fieldset.append(hint);
    }
    const update = () => { open.disabled = close.disabled = closed.checked; };
    closed.onchange = update;
    update();
    week.append(fieldset);
    return {day,closed,open,close};
  });
  toggle.onclick = () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
    if (!panel.hidden) days[0].closed.focus();
  };
  byId('save-business-hours').onclick = () => {
    try {
      const nextHours = days.map(({day,closed,open,close}) => readBusinessDay(day,closed.checked,open.value,close.value));
      businessHours = nextHours;
    } catch (error) {
      status.textContent = error.message;
      return;
    }
    try {
      localStorage.setItem(tabStorageKey('escala5x2-business-hours'),JSON.stringify(businessHours));
      status.textContent = 'Horário da empresa salvo.';
    } catch {
      status.textContent = 'Horário aplicado nesta sessão.';
    }
    updateHolidayList();
    setupClerkRecommendations();
    markSchedulePending();
  };
}
function markSchedulePending() {
  saveTabDraft();
  if (result) byId('coverage-date').onchange?.();
  const current = Boolean(result) && readGenerationInput().fingerprint===generatedFingerprint;
  setScheduleExports(current);
  byId('status').textContent = current ? 'A escala já está atualizada.' : 'Configurações alteradas. Clique em Gerar escala para aplicar.';
}
function minutesOfDay(time) {
  const [hours,minutes] = time.split(':').map(Number);
  return hours*60+minutes;
}
function withinHours(minute,start,end) {
  const opening = minutesOfDay(start);
  const closing = minutesOfDay(end);
  return closing > opening ? minute >= opening && minute < closing : minute >= opening || minute < closing;
}
function coverageSlots(weekday,date) {
  const hours = effectiveBusinessHours(weekday,date);
  if (hours.closed) return [];
  return Array.from({length:96},(_,i) => i*15+7)
    .filter(minute => withinHours(minute,hours.open,hours.close));
}
function slotsForShift(shift,slots,date,role) {
  const {periods,lunch} = shiftDayTiming(shift,date,role);
  return slots.filter(minute =>
    periods.some(([start,end]) => withinHours(minute,start,end)) &&
    (!lunch || !withinHours(minute,lunch[0],lunch[1]))
  );
}
function standardShiftIndexes(role) {
  const indexes = [0,1,2];
  const configured = indexes.filter(index => shiftHoursConfig(shifts[index],role).periods.length);
  return configured.length ? configured : indexes;
}
function sundayClerkCounts(date) {
  const reducedCount = reducedClerkCountForDate(date);
  if (reducedCount) return [reducedCount];
  const selected = clerkPatterns.get(clerkRecommendations.sunday);
  const total = selected ? selected.reduce((sum,count) => sum+count,0) : 5;
  if (clerkRecommendations.sunday==='2-2') return strictSundayCoverage() ? [4] : [4,3];
  return total>=4 ? [6,5,4].filter(count => count<=total) : [total];
}
function sundayClerkTargets(count) {
  return [...clerkPatterns.values()].find(pattern => pattern.reduce((sum,staff) => sum+staff,0)===count);
}
function clerkSunday(date,mode) {
  const cycle = cycleDay(date);
  return cycle%7===6 && !sundayOff(mode,cycle) && !effectiveBusinessHours(6,date).closed;
}
function sundayClerkConflict(schedule) {
  if (!hasCoverageRole(schedule.people,'Balconista')) return;
  return schedule.dates.find(day => {
    if (!clerkSunday(day.date,schedule.mode) && !strictSaturdayCoverage(day.date) && !strictWeekdayCoverage(day.date)) return false;
    const assigned = schedule.dailyShifts.get(day.date);
    const workers = schedule.people.filter(person => !offOn(person,day.date) &&
      (coverageFor(schedule,person,day.date)?.role ?? person.role)==='Balconista');
    if (strictWeekdayCoverage(day.date)) return shifts.slice(0,2).some(shift=>
      workers.filter(person=>staffingShift(assigned?.get(person) ?? person.shift,day.date,'Balconista')===shift).length<2);
    if (strictSaturdayCoverage(day.date)) return workers.length!==strictSaturdayCount() ||
      shifts.slice(0,3).some((shift,i)=>workers.filter(person=>
        staffingShift(assigned?.get(person) ?? person.shift,day.date,'Balconista')===shift).length!==clerkPatterns.get(clerkRecommendations.saturday)[i]);
    if (reducedClerkCountForDate(day.date)) return workers.length!==sundayClerkCounts(day.date)[0];
    return !sundayClerkCounts(day.date).includes(workers.length) || shifts.slice(0,3).some((shift,index) =>
      workers.filter(person => staffingShift(assigned?.get(person) ?? person.shift,day.date,'Balconista')===shift).length!==sundayClerkTargets(workers.length)[index]);
  });
}
function sundayClerkError(day) {
  if (strictWeekdayCoverage(day.date)) return new CoverageError('Em '+formatDate(day.iso,true)+', não foi possível garantir dois balconistas em cada turno durante a semana. Confira a cobertura, folgas agendadas e reservas de caixa.');
  if (strictSaturdayCoverage(day.date)) return new CoverageError('Em '+formatDate(day.iso,true)+', não foi possível garantir '+strictSaturdayCount()+' balconistas no sábado sem comprometer a cobertura. Confira as folgas agendadas e o rodízio.');
  if (strictSundayCoverage() && !reducedClerkCountForDate(day.date)) return new CoverageError('Em '+formatDate(day.iso,true)+', não foi possível garantir 2 balconistas no 1º turno e 2 no 2º turno. Confira as folgas agendadas, fixas e os limites de domingos seguidos.');
  return new CoverageError('Em '+formatDate(day.iso,true)+', a distribuição de balconistas escolhida para domingo entra em conflito com a cobertura. Confira a recomendação, as folgas e os turnos definidos para essa data.');
}
function canCoverShift(person,shift,date) {
  if (exceptionalWeekendFixed(person,date)) return shift===exceptionalShift;
  return Boolean(specialStaffDay(date)) || shift===person.shift || !person.blockedShifts?.includes(shift);
}
function noEligibleShift(person,day) {
  return Error('Em '+formatDate(day.iso)+', '+person.name+' está sem um turno disponível. Confira as restrições de cobertura nos ajustes do funcionário.');
}
function roleOnDate(person,iso) {
  return person.roleOverrides?.[iso] ?? person.role;
}
function assignDailyShifts(schedule) {
  const dailyShifts = new Map();
  const staff = [...schedule.people].sort((a,b) =>
    a.name.localeCompare(b.name,'pt-BR') || a.role.localeCompare(b.role) || a.shift.localeCompare(b.shift)
  );
  for (const day of schedule.dates) {
    const workingRole = person => roleOnDate(person,day.iso);
    const weekend = day.label === 'Sáb' || day.label === 'Dom';
    const specialDay = Boolean(specialStaffDay(day.date));
    const requiredCash = requiredCashShifts(day.date,schedule.mode);
    const workers = staff.filter(person => !offOn(person,day.date));
    const cashWorking = workers.filter(person => workingRole(person) === 'Caixa').length;
    const nominalCash = cashStaffRequirement(day.date,schedule.mode,schedule.cashRelief);
    const cashTarget = nominalCash === 3 && schedule.allowTwoCash && cashWorking === 2 ? 2 : nominalCash;
    const clerkWorking = workers.filter(person => workingRole(person) === 'Balconista').length;
    const clerkTarget = schedule.allowShortage && requiredCash
      ? Math.max(clerkWorking,2) : clerkWorking;
    const recommended = clerkRecommendation(day.date);
    const counterTargets = clerkSunday(day.date,schedule.mode) ? sundayClerkTargets(clerkWorking)
      : recommended ? clerkTargetsForDate(day.date,clerkWorking) : requiredCash ? counterShiftTargets(clerkTarget) : undefined;
    const whatsappTargets = whatsappShiftTargets(workers.filter(person => workingRole(person) === 'WhatsApp').length);
    const totals = [0,0,0];
    const roleCounts = new Map();
    const assigned = new Map();
    const slots = weekend || requiredCash ? coverageSlots(cycleDay(day.date)%7,day.date) : [];
    const slotsByRole = new Map(teamRoles.map(([role]) =>
      [role,shifts.slice(0,3).map(shift => slotsForShift(shift,slots,day.date,role))]
    ));
    const staffing = new Map();
    function assign(person,index,actualShift=shifts[index]) {
      if (!roleCounts.has(workingRole(person))) roleCounts.set(workingRole(person),[0,0,0]);
      if (!staffing.has(workingRole(person))) staffing.set(workingRole(person),new Map());
      const coverage = staffing.get(workingRole(person));
      const actualSlots=actualShift===exceptionalShift ? slotsForShift(actualShift,slots,day.date,workingRole(person))
        : slotsByRole.get(workingRole(person))[index];
      for (const slot of actualSlots) coverage.set(slot,(coverage.get(slot) ?? 0)+1);
      roleCounts.get(workingRole(person))[index]++;
      totals[index]++;
      assigned.set(person,actualShift);
    }
    const available = workers.filter(person => {
      if (workingRole(person)===pharmacistRole) {
        if (person.shiftOverrides?.[day.iso]) assigned.set(person,pharmacistRole);
        return false;
      }
      const index = shifts.slice(0,3).indexOf(person.shiftOverrides?.[day.iso]);
      if (index < 0) {
        if (!usesExceptionalShift(person,day.date)) return true;
        if (exceptionalWeekendFixed(person,day.date)) {
          const slot=shifts.slice(0,3).indexOf(staffingShift(exceptionalShift,day.date,workingRole(person)));
          assign(person,slot,exceptionalShift);
        } else assigned.set(person,exceptionalShift);
        return false;
      }
      assign(person,index);
      return false;
    });
    if (!weekend && !requiredCash) {
      if (specialDay) for (const person of available.filter(person => person.shift===exceptionalShift)) {
        const counts = roleCounts.get(workingRole(person)) ?? [0,0,0];
        const [index] = standardShiftIndexes(workingRole(person)).sort((a,b) => counts[a]-counts[b]);
        assign(person,index);
      }
      for (const role of ['Caixa','WhatsApp']) {
        const count = workers.filter(person => workingRole(person) === role).length;
        const targets = role === 'Caixa' ? (count>=2 && count<=4 ? counterShiftTargets(count) : undefined) : whatsappTargets;
        if (!targets) continue;
        const pending = [];
        for (const person of available.filter(person => workingRole(person) === role && !assigned.has(person))) {
          const preferred = shifts.slice(0,3).indexOf(person.shift);
          const used = roleCounts.get(role) ?? [0,0,0];
          if (preferred >= 0 && used[preferred] < targets[preferred]) assign(person,preferred);
          else pending.push(person);
        }
        for (const person of pending) {
          const used = roleCounts.get(role) ?? [0,0,0];
          const index = targets.findIndex((target,i) => used[i] < target && canCoverShift(person,shifts[i],day.date));
          if (index>=0) assign(person,index);
        }
      }
      if (assigned.size) dailyShifts.set(day.date,assigned);
      continue;
    }
    // A data estabiliza o sorteio ao recarregar a escala.
    let seed = (day.date/DAY) >>> 0;
    function random() {
      seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
      return seed/4294967296;
    }
    for (let i=available.length-1;i>0;i--) {
      const j = Math.floor(random()*(i+1));
      [available[i],available[j]] = [available[j],available[i]];
    }
    // Aloque primeiro quem tem menos opções de turno no dia.
    available.sort((a,b) => (specialDay ? 0 : (b.blockedShifts?.length ?? 0)-(a.blockedShifts?.length ?? 0)) ||
      Number(b.shift===exceptionalShift)-Number(a.shift===exceptionalShift));
    for (const person of available) {
      const eligible = (specialDay && workingRole(person)===deliveryRole ? [0,1]
        : person.shift===exceptionalShift ? standardShiftIndexes(workingRole(person)) : [0,1,2])
        .filter(index => canCoverShift(person,shifts[index],day.date));
      if (!eligible.length) throw noEligibleShift(person,day);
      const counts = roleCounts.get(workingRole(person)) ?? [0,0,0];
      if (workingRole(person) === 'Caixa' && cashTarget) {
        const index = eligible.find(i => i<cashTarget && counts[i]===0) ??
          (person.shift===exceptionalShift ? eligible[0] : undefined);
        if (index !== undefined) assign(person,index);
        continue;
      }
      const targets = workingRole(person)==='Balconista' ? counterTargets : workingRole(person)==='WhatsApp' ? whatsappTargets
        : workingRole(person)==='Caixa' && cashWorking>=2 && cashWorking<=4 ? counterShiftTargets(cashWorking) : undefined;
      if (!weekend && !targets && person.shift!==exceptionalShift) continue;
      const draw = [0,1,2].map(() => random());
      const coverage = staffing.get(workingRole(person));
      const shiftSlots = slotsByRole.get(workingRole(person));
      const timed = shiftSlots.every(hours => hours.length) ||
        shifts.slice(0,3).every(shift => shiftHoursConfig(shift,workingRole(person)).periods.length);
      const benefit = shiftSlots.map(hours => timed
        ? hours.reduce((sum,slot) => sum + 1/(1+(coverage?.get(slot) ?? 0)),0)
        : 0);
      const fit = eligible.filter(i => !targets || counts[i] < targets[i]);
      const choices = fit.length ? fit : eligible;
      const [index] = choices.sort((a,b) =>
        counts[a]-counts[b] ||
        benefit[b]-benefit[a] || totals[a]-totals[b] || draw[a]-draw[b]
      );
      assign(person,index);
    }
    dailyShifts.set(day.date,assigned);
  }
  return dailyShifts;
}
function restoreReferenceShifts(schedule) {
  if (!schedule.people.some(person => Object.keys(person.referenceDays ?? {}).length)) return;
  for (const day of schedule.dates) {
    const assigned = schedule.dailyShifts.get(day.date) ?? new Map();
    const shiftFor = person => assigned.get(person) ?? person.shift;
    for (const person of schedule.people) {
      const wanted = person.historyShifts?.[day.iso];
      if (!shifts.slice(0,3).includes(wanted) || !canCoverShift(person,wanted,day.date) || offOn(person,day.date) ||
          person.shiftOverrides?.[day.iso] || coverageFor(schedule,person,day.date)) continue;
      const current = shiftFor(person);
      if (current===wanted || !shifts.slice(0,3).includes(current)) continue;
      const partner = schedule.people.find(other => other.role===person.role && !offOn(other,day.date) &&
        !other.shiftOverrides?.[day.iso] && !coverageFor(schedule,other,day.date) && shiftFor(other)===wanted &&
        other.historyShifts?.[day.iso]!==wanted && other.shift!==exceptionalShift && canCoverShift(other,current,day.date));
      if (!partner || person.shift===exceptionalShift) continue;
      assigned.set(person,wanted);
      assigned.set(partner,current);
      schedule.dailyShifts.set(day.date,assigned);
    }
  }
}
function assignIntermediateClerkWithoutPharmacist(schedule) {
  const pharmacists = schedule.people.filter(person => person.role===pharmacistRole);
  for (const day of schedule.dates) {
    if (cycleDay(day.date)%7>=5 || continuousRoleDay(day.date,'Balconista') ||
        pharmacists.some(person => !onVacation(person,day.iso))) continue;
    const working = schedule.people.filter(person => !offOn(person,day.date) &&
      (coverageFor(schedule,person,day.date)?.role ?? person.role)==='Balconista');
    if (working.length!==3) continue;
    const assigned = schedule.dailyShifts.get(day.date) ?? new Map();
    const shiftFor = person => assigned.get(person) ?? person.shift;
    if (working.some(person => shiftFor(person)===shifts[2])) continue;
    const candidates = working.filter(person => !person.shiftOverrides?.[day.iso] &&
      !coverageFor(schedule,person,day.date) && shiftFor(person)!==exceptionalShift && canCoverShift(person,shifts[2],day.date));
    const redundancy = person => working.filter(other => shiftFor(other)===shiftFor(person)).length;
    const priority = person => shiftPreferenceScore(person,shifts[2])-shiftPreferenceScore(person,shiftFor(person));
    candidates.sort((a,b) => redundancy(b)-redundancy(a) || priority(b)-priority(a));
    const [person] = candidates;
    if (!person) continue;
    assigned.set(person,shifts[2]);
    schedule.dailyShifts.set(day.date,assigned);
  }
}
function shiftPreferenceScore(person,shift) {
  const [first,second,intermediate] = shifts;
  switch (person.shiftPreference) {
    case 'first': return Number(shift===first);
    case 'second': return Number(shift===second);
    case 'split': return Number(shift===intermediate);
    case 'regular': return Number(shift===first || shift===second);
    default: return 0;
  }
}
function applyShiftPreferences(schedule) {
  if (!schedule.people.some(person => person.shiftPreference)) return;
  for (const day of schedule.dates) {
    const assigned = schedule.dailyShifts.get(day.date) ?? new Map();
    const standard = shifts.slice(0,3);
    const special = Boolean(specialStaffDay(day.date));
    const shiftFor = person => assigned.get(person) ?? person.shift;
    const workers = schedule.people.filter(person => person.role!==pharmacistRole &&
      !offOn(person,day.date) && !person.shiftOverrides?.[day.iso] && !coverageFor(schedule,person,day.date) &&
      !continuousRoleDay(day.date,person.role) && standard.includes(shiftFor(person)));
    const eligible = (person,shift) => canCoverShift(person,shift,day.date) &&
      (!special || person.shift!==exceptionalShift || standardShiftIndexes(person.role).includes(standard.indexOf(shift)));
    let improved;
    do {
      improved = false;
      for (const [index,person] of workers.entries()) {
        for (const partner of workers.slice(index+1)) {
          if (person.role!==partner.role) continue;
          const first = shiftFor(person);
          const second = shiftFor(partner);
          if (first===second) continue;
          const gain = shiftPreferenceScore(person,second)+shiftPreferenceScore(partner,first) -
            shiftPreferenceScore(person,first)-shiftPreferenceScore(partner,second);
          if (gain<=0 || !eligible(person,second) || !eligible(partner,first)) continue;
          assigned.set(person,second);
          assigned.set(partner,first);
          schedule.dailyShifts.set(day.date,assigned);
          improved = true;
        }
      }
    } while (improved);
  }
}
function assignWeekendDeliveryShifts(schedule) {
  const allowed = shifts.slice(0,2);
  const configured = allowed.filter(shift => shiftHoursConfig(shift,deliveryRole).periods.length);
  const choices = configured.length ? configured : allowed;
  for (const day of schedule.dates) {
    if (!specialStaffDay(day.date)) continue;
    const assigned = schedule.dailyShifts.get(day.date) ?? new Map();
    const workers = schedule.people.filter(person => !offOn(person,day.date) &&
      (coverageFor(schedule,person,day.date)?.role ?? person.role)===deliveryRole);
    if (workers.length===3) continue;
    const counts = new Map(allowed.map(shift => [shift,0]));
    const pending = [];
    for (const person of workers) {
      const shift = assigned.get(person) ?? person.shift;
      const slot=exceptionalWeekendFixed(person,day.date) ? staffingShift(shift,day.date,deliveryRole) : shift;
      if (counts.has(slot)) counts.set(slot,counts.get(slot)+1);
      else if (!exceptionalWeekendFixed(person,day.date)) pending.push(person);
    }
    for (const person of pending) {
      const eligible = choices.filter(shift => canCoverShift(person,shift,day.date));
      const fallback = eligible.length ? eligible : allowed.filter(shift => canCoverShift(person,shift,day.date));
      if (!fallback.length) throw noEligibleShift(person,day);
      const shift = fallback.reduce((best,next) => counts.get(next)<counts.get(best) ? next : best);
      assigned.set(person,shift);
      counts.set(shift,counts.get(shift)+1);
      schedule.dailyShifts.set(day.date,assigned);
    }
  }
}
function rotateSpecialDayShifts(schedule) {
  const prior = new Map(schedule.people.map(person => [person,new Map()]));
  const categories = date => {
    const weekday = cycleDay(date)%7;
    return [holidays.has(isoDate(date)) ? 'holiday' : undefined,
      weekday===5 ? 'saturday' : weekday===6 ? 'sunday' : undefined].filter(Boolean);
  };
  function remember(person,category,shift) {
    const history = prior.get(person);
    if (!history.has(category)) history.set(category,[]);
    const recent = history.get(category);
    recent.push(shift);
    if (recent.length>6) recent.shift();
  }
  for (const person of schedule.people) {
    for (const [iso,shift] of Object.entries(person.historyShifts ?? {}).sort()) {
      if (iso>=schedule.start) break;
      for (const category of categories(Date.parse(iso))) remember(person,category,shift);
    }
  }
  for (const day of schedule.dates) {
    const kinds = categories(day.date);
    if (!kinds.length) continue;
    const assigned = schedule.dailyShifts.get(day.date) ?? new Map();
    const shiftFor = person => assigned.get(person) ?? person.shift;
    const workers = schedule.people.filter(person => !offOn(person,day.date) &&
      person.role!==pharmacistRole && !continuousRoleDay(day.date,person.role) &&
      shifts.slice(0,3).includes(shiftFor(person)));
    const eligible = workers.filter(person => !person.shiftOverrides?.[day.iso] &&
      !coverageFor(schedule,person,day.date) &&
      !(person.referenceDays?.[day.iso]==='T' && person.historyShifts?.[day.iso]===shiftFor(person)));
    const canUse = (person,shift) => {
      if (!canCoverShift(person,shift,day.date)) return false;
      if (shiftPreferenceScore(person,shift)<shiftPreferenceScore(person,shiftFor(person))) return false;
      return person.shift!==exceptionalShift || standardShiftIndexes(person.role).includes(shifts.indexOf(shift));
    };
    const cost = (person,shift) => kinds.reduce((sum,kind) => {
      const recent = prior.get(person).get(kind) ?? [];
      return sum + recent.filter(item => item===shift).length + 3*Number(recent.at(-1)===shift);
    },0);
    for (const [i,person] of eligible.entries()) {
      const current = shiftFor(person);
      let best = 0;
      let partner;
      for (const other of eligible.slice(i+1)) {
        const next = shiftFor(other);
        if (person.role!==other.role || next===current || !canUse(person,next) || !canUse(other,current)) continue;
        const improvement = cost(person,current)+cost(other,next)-cost(person,next)-cost(other,current);
        if (improvement>best) { best = improvement; partner = other; }
      }
      if (!partner) continue;
      assigned.set(person,shiftFor(partner));
      assigned.set(partner,current);
      schedule.dailyShifts.set(day.date,assigned);
    }
    for (const person of workers) for (const kind of kinds) remember(person,kind,shiftFor(person));
  }
}
function reliefShiftPlan(role,staff,day,mode,assigned,preferred,allowTwo,cashRelief,locked = new Map(),allowShortage = false) {
  const total = staff.length;
  const special = requiredCashShifts(day.date,mode);
  let targets;
  if (role === 'Caixa') {
    const requirement = cashStaffRequirement(day.date,mode,cashRelief);
    if (requirement !== null && !allowedCashTargets(requirement,allowTwo).includes(total) && !(allowShortage && total<requirement)) return null;
    if (!special && total === 0) return null;
    if (total>=2 && total<=4) targets = counterShiftTargets(total);
  }
  if (role === 'WhatsApp') {
    if (!allStaffWorkDay(day.date)) {
      const bounds = roleStaffBounds(role,day.date,mode,Infinity);
      if (total<bounds.minimum || total>bounds.limit) return null;
    }
    targets = whatsappShiftTargets(total);
  }
  if (role === 'Balconista') {
    const bounds = roleStaffBounds(role,day.date,mode,Infinity);
    if (total<bounds.minimum || total>bounds.limit) return null;
    if (clerkSunday(day.date,mode)) targets = sundayClerkTargets(total);
    else if ((special || clerkRecommendation(day.date)) && total>=1) targets = clerkTargetsForDate(day.date,total);
  }
  if (!(role==='Balconista' && clerkSunday(day.date,mode)) &&
      (continuousRoleDay(day.date,role) || (role==='Balconista' && total===1 && clerkRecommendation(day.date)))) targets = undefined;
  if (staff.some(person => locked.has(person) && person.shiftOverrides?.[day.iso] &&
    person.shiftOverrides[day.iso] !== locked.get(person))) return null;
  const specialDay = Boolean(specialStaffDay(day.date));
  const plan = new Map();
  if (!targets) {
    for (const person of staff) {
      const pinned = locked.get(person) ?? person.shiftOverrides?.[day.iso];
      const usual = preferred.get(person) ?? assigned.get(person) ?? person.shift;
      if (exceptionalWeekendFixed(person,day.date) && pinned && pinned!==exceptionalShift) return null;
      const shift = pinned ?? (usesExceptionalShift(person,day.date) ? exceptionalShift : usual);
      const eligible = standardShiftIndexes(role);
      const fallback = specialDay && !exceptionalWeekendFixed(person,day.date) && (shift===exceptionalShift ||
        (!pinned && person.shift===exceptionalShift && !eligible.includes(shifts.indexOf(shift))));
      const effective = fallback ? shifts[eligible[0]] : shift;
      if (!canCoverShift(person,effective,day.date) && effective!==person.shiftOverrides?.[day.iso]) {
        if (pinned) return null;
        const choices = specialDay && role===deliveryRole ? [0,1] : eligible;
        const alternative = [assigned.get(person),person.shift,...choices.map(index => shifts[index])]
          .find(candidate => choices.includes(shifts.indexOf(candidate)) && canCoverShift(person,candidate,day.date));
        if (!alternative) return null;
        plan.set(person,alternative);
      } else plan.set(person,effective);
    }
    return plan;
  }
  const remaining = [...targets];
  const eligibleFor = person => specialDay && person.shift===exceptionalShift ? standardShiftIndexes(role) : [0,1,2];
  const fill = (person,shift) => {
    const i = shifts.slice(0,3).indexOf(shift===exceptionalShift ? staffingShift(shift,day.date,role) : shift);
    if (!eligibleFor(person).includes(i) || remaining[i]<=0 ||
        (!canCoverShift(person,shift,day.date) && person.shiftOverrides?.[day.iso]!==shift)) return false;
    remaining[i]--;
    plan.set(person,shift);
    return true;
  };
  for (const person of staff) {
    const pinned = locked.get(person) ?? person.shiftOverrides?.[day.iso];
    if (exceptionalWeekendFixed(person,day.date)) {
      if (pinned && pinned!==exceptionalShift) return null;
      if (!fill(person,exceptionalShift)) return null;
    } else {
      if (!pinned && !specialDay && person.shift===exceptionalShift) plan.set(person,exceptionalShift);
      if (pinned && !fill(person,pinned)) return null;
    }
  }
  for (const person of staff) {
    if (!plan.has(person)) fill(person,preferred.get(person) ?? assigned.get(person) ?? person.shift);
  }
  for (const person of staff) {
    if (plan.has(person)) continue;
    const i = eligibleFor(person).find(index => remaining[index]>0 && canCoverShift(person,shifts[index],day.date));
    if (i===undefined) return null;
    fill(person,shifts[i]);
  }
  return plan;
}
function applyReliefCoverage(schedule) {
  schedule.reliefCoverage = new Map();
  const relief = schedule.people.filter(person => person.reliefRole);
  if (!relief.length && !schedule.people.some(person => person.roleOverrides)) return;
  for (const day of schedule.dates) {
    const workers = schedule.people.filter(person => !offOn(person,day.date));
    const absent = schedule.people.filter(person => offOn(person,day.date));
    const assigned = schedule.dailyShifts.get(day.date) ?? new Map();
    const covered = new Set();
    const coverage = new Map();
    const locked = new Map();
    for (const person of workers) {
      const role = roleOnDate(person,day.iso);
      if (role!==person.role) coverage.set(person,{role,manual:true});
    }
    const effective = person => coverage.get(person)?.role ?? person.role;
    const requirement = cashStaffRequirement(day.date,schedule.mode,schedule.cashRelief);
    if (requirement !== null && relief.some(person => coversRole(person,'Caixa'))) {
      const targets = allowedCashTargets(requirement,schedule.allowTwoCash);
      if (schedule.allowShortage) for (let target=targets.at(-1)-1;target>0;target--) targets.push(target);
      for (const target of targets) {
        const placed = cashReliefMatches(workers,schedule.people,day,target,matches => {
          const proposed = new Map();
          const wished = new Map();
          for (const [person,colleague] of matches) {
            wished.set(person,colleague.shift);
            if (fixedReliefAssignment(person,colleague,schedule.people)) proposed.set(person,colleague.shift);
          }
          const homePlans = [];
          for (const role of new Set([...matches.keys()].map(person => person.role))) {
            const remaining = workers.filter(person => effective(person)===role && !matches.has(person));
            const home = reliefShiftPlan(role,remaining,day,schedule.mode,assigned,new Map(),schedule.allowTwoCash,schedule.cashRelief);
            if (!home) return false;
            homePlans.push(home);
          }
          const cash = workers.filter(person => effective(person)==='Caixa' || matches.has(person));
          const placement = reliefShiftPlan('Caixa',cash,day,schedule.mode,assigned,wished,schedule.allowTwoCash,schedule.cashRelief,proposed,schedule.allowShortage);
          if (!placement) return false;
          for (const plan of [...homePlans,placement]) for (const [person,shift] of plan) assigned.set(person,shift);
          for (const [person,colleague] of matches) {
            covered.add(colleague);
            coverage.set(person,{role:'Caixa',name:colleague.name});
          }
          for (const [person,shift] of proposed) locked.set(person,shift);
          return true;
        });
        if (placed) break;
      }
    }
    const openings = absent.filter(person => person.role==='Caixa' && person.shift===shifts[0]);
    const prefersOpening = person => openings.some(colleague => preferredCashOpeningRelief(person,colleague));
    const orderedRelief = openings.length ? [...relief].sort((a,b) => Number(prefersOpening(b))-Number(prefersOpening(a))) : relief;
    for (const person of orderedRelief) {
      if (!workers.includes(person) || person.roleOverrides?.[day.iso] || coverage.has(person)) continue;
      for (const target of reliefTargets(person.reliefRole)) {
        if (target==='Caixa' && requirement!==null) continue;
        const roleWorkers = workers.filter(other => other !== person && effective(other) === target);
        const choices = absent.filter(other => other.role === target && !covered.has(other) && reliefCoversShift(person,other,schedule.people))
          .sort((a,b) => Number(preferredCashOpeningRelief(person,b))-Number(preferredCashOpeningRelief(person,a)) ||
            Number(b.shift === person.shift)-Number(a.shift === person.shift));
        for (const colleague of choices) {
          const wished = new Map([[person,colleague.shift]]);
          const fixed = fixedReliefAssignment(person,colleague,schedule.people);
          const proposed = new Map(locked);
          if (fixed) proposed.set(person,colleague.shift);
          const placement = reliefShiftPlan(target,[...roleWorkers,person],day,schedule.mode,assigned,wished,schedule.allowTwoCash,schedule.cashRelief,proposed,target==='Balconista' && schedule.allowShortage);
          if (!placement) continue;
          const remaining = workers.filter(other => other !== person && effective(other) === person.role);
          const replacement = target === person.role ? new Map() : reliefShiftPlan(person.role,remaining,day,schedule.mode,assigned,new Map(),schedule.allowTwoCash,schedule.cashRelief,locked);
          if (!replacement) continue;
          for (const [worker,shift] of [...replacement,...placement]) assigned.set(worker,shift);
          if (fixed) locked.set(person,colleague.shift);
          covered.add(colleague);
          coverage.set(person,{role:target,name:colleague.name,colleague});
          break;
        }
        if (coverage.has(person)) break;
      }
    }
    if (coverage.size) {
      schedule.reliefCoverage.set(day.date,coverage);
      schedule.dailyShifts.set(day.date,assigned);
    }
  }
}
function deliveryDayOpen(day) {
  const weekday = cycleDay(day.date)%7;
  return !effectiveBusinessHours(weekday,day.date).closed;
}
function deliveryCoverageConflict(schedule,dates = schedule.dates) {
  if (!schedule.people.some(person => person.role===deliveryRole)) return undefined;
  return dates.find(day => {
    if (!deliveryDayOpen(day)) return false;
    const assigned = schedule.dailyShifts.get(day.date) ?? new Map();
    const workers = schedule.people.filter(person => !offOn(person,day.date) &&
      (coverageFor(schedule,person,day.date)?.role ?? person.role)===deliveryRole);
    if (staggeredLunchDay(day.date)) return workers.length!==1;
    const [first,second,intermediate] = shifts;
    const threeWorkers = workers.length===3;
    const special = Boolean(specialStaffDay(day.date));
    if (!threeWorkers && special && workers.some(person => person.shiftOverrides?.[day.iso]===intermediate)) return true;
    const current = person => person.shiftOverrides?.[day.iso] ?? assigned.get(person) ?? person.shift;
    const actual = (person,shift) => actualShiftForSlot(person,shift,day.date,deliveryRole);
    const eligible = (person,shift) => {
      const target=actual(person,shift);
      return target!==undefined && (current(person)===target ||
        (!person.shiftOverrides?.[day.iso] && (threeWorkers || special || person.shift!==exceptionalShift) &&
          canCoverShift(person,target,day.date)));
    };
    let best;
    let lowest = Infinity;
    for (const opener of workers.filter(person => eligible(person,first))) {
      for (const closer of workers.filter(person => person!==opener && eligible(person,second))) {
        const plan = [[opener,first],[closer,second]];
        if (threeWorkers) {
          const third = workers.find(person => person!==opener && person!==closer);
          if (!eligible(third,intermediate)) continue;
          plan.push([third,intermediate]);
        }
        const changes = plan.filter(([person,shift]) => current(person)!==actual(person,shift)).length;
        if (changes<lowest) {
          best = plan;
          lowest = changes;
        }
      }
    }
    if (!best) return true;
    for (const [person,shift] of best) assigned.set(person,actual(person,shift));
    schedule.dailyShifts.set(day.date,assigned);
    return false;
  });
}
function deliveryCoverageError(day) {
  if (staggeredLunchDay(day.date)) return Error('Em '+formatDate(day.iso,true)+', o expediente reduzido precisa de um entregador. Confira as folgas e a cobertura.');
  return Error('Em '+formatDate(day.iso,true)+', não foi possível distribuir os turnos de entregador. São necessários o 1º e o 2º turno e, com três entregadores, também o intermediário. Confira a equipe disponível, as folgas e os turnos definidos.');
}
function repairIndependentDelivery(schedule) {
  const {people,dates,outsourced} = schedule;
  const drivers = people.filter(person => person.role===deliveryRole);
  if (!drivers.length || hasDeliveryRelief(people)) return;
  const first = dates[0].date;
  const last = dates.at(-1).date;
  if (!deliveryCoverageConflict(independentDeliveryTrial(schedule,last)) &&
      !drivers.some(person=>!holidayPairFits(person,consecutiveOpenHolidayPairs(dates)) ||
        weekendRestPairs(person,dates,schedule.mode).some(({previous,day})=>offOn(person,previous) && offOn(person,day.date)))) return;
  const weeks = Map.groupBy(dates,day => sundayWeekStart(day.date));
  const holidayRuns = holidayRunsInPeriod(dates);
  const holidayPairs=consecutiveOpenHolidayPairs(dates);
  const holidayDates = [...holidays].sort().map(iso => Date.parse(iso+'T00:00:00Z'));
  const options = [...weeks].map(([sunday,week]) => {
    const end = week.at(-1).date;
    const days = Array.from({length:7},(_,i) => sunday+i*DAY);
    const editable = days.filter(date => date>=first);
    return {sunday,week,end,editable,choices:drivers.map(person => {
      const priorDays = days.filter(date => date<first);
      const recorded = priorDays.filter(date => person.history?.[isoDate(date)]);
      const fixed = recorded.filter(date => regularOffOn(person,date)).length;
      const unknownDays = priorDays.length-recorded.length;
      const required = editable.filter(date => date!==sunday &&
        (fixedRestOn(person,date) || (!holidays.has(isoDate(date)) && person.markedOff?.has(isoDate(date)))));
      const baseSundayOff = Boolean(regularOffOn(person,sunday));
      const fixedSunday = sunday<first || schedule.mode==='sunday-off' ||
        fixedRestOn(person,sunday) || person.markedOff?.has(isoDate(sunday)) || holidayClosed(isoDate(sunday));
      const sundayOptions = person.shiftOverrides?.[isoDate(sunday)] || pendingRestOn(person,isoDate(sunday)) ? [false] : fixedSunday
        ? [sunday>=first && (schedule.mode==='sunday-off' || fixedRestOn(person,sunday) || person.markedOff?.has(isoDate(sunday)) ||
          holidayClosed(isoDate(sunday)))]
        : [baseSundayOff,!baseSundayOff];
      const available = editable.filter(date => date!==sunday && !required.includes(date) &&
        !person.shiftOverrides?.[isoDate(date)] && !holidays.has(isoDate(date)) && !allStaffWorkDay(date) && !personalRestBlocked(person,date) && !pendingRestOn(person,isoDate(date)));
      const patterns = sundayOptions.flatMap(sundayOff => {
        const count = 2-fixed-required.length-Number(sundayOff);
        const pairs = [[],...available.map(date => [date]),
          ...available.flatMap((date,i) => available.slice(i+1).map(other => [date,other]))]
          .filter(pair => pair.length<=count && pair.length+unknownDays>=count);
        return pairs.map(pair => [...required,...pair,...(sundayOff ? [sunday] : [])]);
      }).sort((a,b) =>
        referenceRestCost(person,a,editable)-referenceRestCost(person,b,editable) ||
        b.filter(date => regularOffOn(person,date)).length-a.filter(date => regularOffOn(person,date)).length);
      const flexible = editable.filter(date => date<=end && date!==sunday && holidays.has(isoDate(date)) &&
        !holidayClosed(isoDate(date)) && !allStaffWorkDay(date) && !personalRestBlocked(person,date) && !onLeave(person,isoDate(date)) &&
        !fixedRestOn(person,date) && !person.markedOff?.has(isoDate(date)) && !person.shiftOverrides?.[isoDate(date)]);
      const holidayPatterns = flexible.reduce((patterns,date) => patterns.flatMap(pattern =>
        person.extraHolidayRest.has(date) ? [[...pattern,date],pattern] : [pattern,[...pattern,date]]),[[]]);
      return {person,patterns,flexible,holidayPatterns};
    })};
  });
  const original = drivers.map(person => [person.regularRestByDate,person.extraHolidayRest]);
  for (const [i,person] of drivers.entries()) {
    person.regularRestByDate = new Map(original[i][0]);
    person.extraHolidayRest = new Set(original[i][1]);
  }
  const failed = new Set();
  function placeWeek(index) {
    if (index===options.length) return true;
    const {sunday,week,end,editable,choices} = options[index];
    const start = week[0].date;
    const trial = outsourced?.length ? independentDeliveryTrial(schedule,start-DAY) : {people:drivers};
    const boundary = trial.people.map(person => {
      const recent = Array.from({length:5},(_,i) => Number(Boolean(offOn(person,start-(i+1)*DAY)))).join('');
      const holidaysWorked = holidayDates.filter(date => date<start).slice(-2)
        .map(date => Number(Boolean(offOn(person,date)))).join('');
      const sundays = (person.role===outsourcedDeliveryRole || person.flexThirdSunday ? [21,14,7] : [14,7]).map(offset => {
        const date = sunday-offset*DAY;
        if (date<first && !person.history?.[isoDate(date)]) return '-';
        return Number(Boolean(person.role===outsourcedDeliveryRole ? offOn(person,date) : regularOffOn(person,date)));
      }).join('');
      return recent+':'+holidaysWorked+':'+sundays;
    }).join('/');
    const key = index+':'+boundary;
    if (failed.has(key)) return false;
    function placeDriver(position) {
      if (position===choices.length) {
        const trial = outsourced?.length ? independentDeliveryTrial(schedule,end)
          : {...schedule,people:drivers,dailyShifts:new Map(),reliefCoverage:new Map()};
        return !deliveryCoverageConflict(trial,week) && placeWeek(index+1);
      }
      const {person,patterns,flexible,holidayPatterns} = choices[position];
      const previousSundays = (person.flexThirdSunday ? [21,14,7] : [14,7]).map(offset => sunday-offset*DAY);
      const knownSunday = date => (date>=first || person.history?.[isoDate(date)]) &&
        !holidayClosed(isoDate(date)) && !onLeave(person,isoDate(date));
      const ordered = [...patterns].sort((a,b) =>
        referenceRestCost(person,a,editable)-referenceRestCost(person,b,editable) ||
        Number(hasAdjacentWeeklyRest(person,a,sunday,first))-Number(hasAdjacentWeeklyRest(person,b,sunday,first)) ||
        repeatedWeeklyRest(person,a,first)-repeatedWeeklyRest(person,b,first));
      for (const pattern of ordered) {
        if (schedule.mode==='rotate' && sunday>=first && knownSunday(sunday) && !fixedRestOverridesSunday(person)) {
          const off = pattern.includes(sunday);
          const previous = previousSundays.at(-1);
          if (knownSunday(previous) && !person.flexSunday && !person.flexThirdSunday && off===Boolean(regularOffOn(person,previous)) &&
              !(off && sundayRestPairException(person,previous,sunday))) continue;
          if (!off && previousSundays.every(date => knownSunday(date) && !regularOffOn(person,date))) continue;
        }
        for (const date of editable) person.regularRestByDate.set(date,pattern.includes(date));
        if (sunday>=first && knownSunday(sunday-7*DAY) && sundayRestPairApplies(person,sunday-7*DAY,sunday,schedule.mode) &&
            offOn(person,sunday-7*DAY) && offOn(person,sunday)) continue;
        for (const holidayPattern of holidayPatterns) {
          for (const date of flexible) {
            if (holidayPattern.includes(date)) person.extraHolidayRest.add(date);
            else person.extraHolidayRest.delete(date);
          }
          const saturday=sunday+6*DAY;
          const previousSaturday=saturday-7*DAY;
          if (saturday>=first && saturday<=end && knownSunday(previousSaturday) &&
              saturdayRestPairApplies(person,previousSaturday,saturday) &&
              offOn(person,previousSaturday) && offOn(person,saturday)) continue;
          if (holidayRuns.some(run => run.at(-1).date<=end && run.at(-1).date>=start &&
              !run.some(({date,iso,past}) => (past && importedRange && !person.history?.[iso]) || offOn(person,date)))) continue;
          if (!holidayPairFits(person,holidayPairs,end)) continue;
          if (!outsourced?.length && week.some(day => deliveryDayOpen(day) &&
            drivers.slice(0,position+1).filter(driver => offOn(driver,day.date)).length>drivers.length-(staggeredLunchDay(day.date) ? 1 : 2))) continue;
          if (preservesRestRuns(person,start,end,undefined,end,first) && placeDriver(position+1)) return true;
        }
      }
      return false;
    }
    if (placeDriver(0)) return true;
    failed.add(key);
    return false;
  }
  if (placeWeek(0)) return;
  for (const [i,person] of drivers.entries()) {
    [person.regularRestByDate,person.extraHolidayRest] = original[i];
  }
}
function hasDeliveryRelief(people) {
  return people.some(person => coversRole(person,deliveryRole) ||
    (person.role===deliveryRole && person.reliefRole));
}
function independentDeliveryTrial(schedule,end) {
  const dates = schedule.dates.filter(day => day.date<=end);
  const people = schedule.people.filter(person => person.role===deliveryRole).concat(
    (schedule.outsourced ?? []).map(person => ({...person,deliveryWorkDates:new Set()}))
  );
  const trial = {...schedule,dates,people,dailyShifts:new Map(),reliefCoverage:new Map()};
  applyOutsourcedDeliveryCoverage(trial);
  return trial;
}
function deliveryCoverageTrial(schedule,end) {
  const dates = schedule.dates.filter(day => day.date<=end);
  const trial = {...schedule,dates};
  trial.dailyShifts = assignDailyShifts(trial);
  applyReliefCoverage(trial);
  trial.people = [...trial.people,...(schedule.outsourced ?? []).map(person => ({
    ...person,deliveryWorkDates:new Set()
  }))];
  applyOutsourcedDeliveryCoverage(trial);
  return trial;
}
function applyOutsourcedDeliveryCoverage(schedule) {
  const backups = schedule.people.filter(person => person.role===outsourcedDeliveryRole);
  const drivers = schedule.people.filter(person => person.role===deliveryRole);
  if (!backups.length || !drivers.length) return;
  const priorHolidays = new Map(holidayRunsInPeriod(schedule.dates).map(run =>
    [run[2].date,run.slice(0,2).map(day => day.date)]
  ));
  for (const day of schedule.dates) {
    if (effectiveBusinessHours(cycleDay(day.date)%7,day.date).closed) continue;
    const coverage = schedule.reliefCoverage.get(day.date) ?? new Map();
    const covered = new Set([...coverage.values()].map(entry => entry.colleague));
    const assigned = schedule.dailyShifts.get(day.date) ?? new Map();
    const sunday = cycleDay(day.date)%7===6;
    const reduced = staggeredLunchDay(day.date);
    if (reduced && schedule.people.some(person => !offOn(person,day.date) &&
      (coverageFor(schedule,person,day.date)?.role ?? person.role)===deliveryRole)) continue;
    const available = backups.filter(person => {
      if (onLeave(person,day.iso) || fixedRestOn(person,day.date) || person.markedOff?.has(day.iso) || pendingRestOn(person,day.iso)) return false;
      if (sunday && [7,14,21].every(offset => !offOn(person,day.date-offset*DAY))) return false;
      return !priorHolidays.get(day.date)?.every(date => !offOn(person,date));
    });
    for (const driver of drivers) {
      if (!offOn(driver,day.date) || onLeave(driver,day.iso) || covered.has(driver)) continue;
      if (!available.length) break;
      const shift = driver.shiftOverrides?.[day.iso] ?? driver.shift;
      const special = Boolean(specialStaffDay(day.date));
      const preferred = available.find(person => person.shift===shift && canCoverShift(person,shift,day.date));
      const candidates = preferred ? [preferred,...available.filter(person => person!==preferred)] : available;
      const placement = candidates.map(person => {
        const requested = shift===exceptionalShift
          ? (special ? shifts[standardShiftIndexes(deliveryRole)[0]] : exceptionalShift)
          : shifts.slice(0,3).includes(shift) ? shift
          : shifts.slice(0,3).includes(person.shift) ? person.shift : shifts[0];
        const allowed = exceptionalWeekendFixed(person,day.date) ? [exceptionalShift]
          : special ? shifts.slice(0,2) : [...shifts.slice(0,3),exceptionalShift];
        const assignedShift = [requested,person.shift,...allowed]
          .find(candidate => allowed.includes(candidate) && canCoverShift(person,candidate,day.date));
        return {person,assignedShift};
      }).find(({assignedShift}) => assignedShift);
      if (!placement) continue;
      const {person,assignedShift} = placement;
      available.splice(available.indexOf(person),1);
      person.deliveryWorkDates.add(day.date);
      assigned.set(person,assignedShift);
      coverage.set(person,{role:deliveryRole,name:driver.name,colleague:driver});
      if (reduced) break;
    }
    if (coverage.size) {
      schedule.reliefCoverage.set(day.date,coverage);
      schedule.dailyShifts.set(day.date,assigned);
    }
  }
}
function cashCoverageConflict(schedule,reducedOnly = false) {
  if (!hasCoverageRole(schedule.people,'Caixa')) return;
  if (!schedule.people.some(person => coversRole(person,'Caixa')) && !schedule.dates.some(day => staggeredLunchDay(day.date))) return;
  for (const day of schedule.dates) {
    if (reducedOnly && !staggeredLunchDay(day.date)) continue;
    const required = cashStaffRequirement(day.date,schedule.mode,schedule.cashRelief);
    if (required === null || (!staggeredLunchDay(day.date) && !schedule.people.some(person => coversRole(person,'Caixa')))) continue;
    const workers = schedule.people.filter(person => !offOn(person,day.date) &&
      (coverageFor(schedule,person,day.date)?.role ?? person.role) === 'Caixa');
    const assigned = schedule.dailyShifts.get(day.date);
    if (!allowedCashTargets(required,schedule.allowTwoCash).includes(workers.length) ||
      (required!==1 && !shifts.slice(0,workers.length).every(shift => workers.some(person => staffingShift(assigned?.get(person) ?? person.shift,day.date,'Caixa') === shift)))) {
      return day;
    }
  }
}
function cashCoverageError(day,schedule) {
  const date = formatDate(day.iso);
  const required = cashStaffRequirement(day.date,schedule.mode,schedule.cashRelief);
  const option = required===3 && !schedule.allowTwoCash ? ' Você pode tentar gerar com a opção de 2 caixas no dia.' : '';
  return new CashCoverageError('Em '+date+', não foi possível preencher os turnos de caixa com os titulares e folguistas disponíveis, preservando as folgas e a cobertura das demais funções.'+option);
}
function coverageFor(schedule,person,date) {
  return schedule.reliefCoverage?.get(date)?.get(person);
}
function dailyRole(person,date) {
  return coverageFor(result,person,date)?.role ?? person.role;
}
function dailyAssignment(person,date) {
  return result.dailyShifts.get(date)?.get(person);
}
function colorDayColumns(table,dates,marked) {
  const columns = dates.map(date => marked.has(date.iso) ? 'day-holiday' : date.label==='Dom' ? 'day-sunday' : date.label==='Sáb' ? 'day-saturday' : 'ordinary-day');
  for (const row of table.rows) {
    if (row.parentElement === table.tHead) continue;
    columns.forEach((style,index) => row.cells[index+1].classList.add(style));
  }
}
function countDaysOff(person,dates) {
  const counts = {total:0,saturday:0,sunday:0,vacation:0,medical:0,holiday:0,noDuty:0};
  for (const day of dates) {
    if (onMedicalLeave(person,day.iso)) { counts.medical++; continue; }
    if (onVacation(person,day.iso)) { counts.vacation++; continue; }
    if (additionalHolidayOff(person,day.iso,day.date)) { counts.holiday++; continue; }
    if (!offOn(person,day.date)) continue;
    if (person.role===outsourcedDeliveryRole) { counts.noDuty++; continue; }
    counts.total++;
    if (day.label === 'Sáb') counts.saturday++;
    if (day.label === 'Dom') counts.sunday++;
  }
  return counts;
}
function clerkCoverageIntervals(schedule,day) {
  return hourlyCoverage(schedule,day)?.series.find(({role}) => role==='Balconista')?.intervals ?? [];
}
function clerkRestCoverageConflict(schedule) {
  if (!schedule.allowClerkCoverRest) return;
  const [opening,,intermediate] = shifts;
  const clerks = schedule.people.filter(person => person.role==='Balconista');
  const openingStaff = clerks.filter(person => classifiedShift(person.shift,undefined,person.role)===opening);
  if (openingStaff.length>=4) return;
  const relief = clerks.filter(person => person.shift===intermediate);
  return schedule.dates.find(day => {
    if (effectiveBusinessHours(cycleDay(day.date)%7,day.date).closed || openingStaff.filter(person =>
      !onLeave(person,day.iso) && (regularOffOn(person,day.date) || person.compensations?.has(day.date))).length<2) return false;
    const assigned = schedule.dailyShifts.get(day.date) ?? new Map();
    schedule.dailyShifts.set(day.date,assigned);
    return !relief.some(person => {
      const requested = person.shiftOverrides?.[day.iso];
      if (offOn(person,day.date) || coverageFor(schedule,person,day.date) ||
        (requested && requested!==opening) || !canCoverShift(person,opening,day.date)) return false;
      const original = assigned.get(person);
      assigned.set(person,opening);
      const intervals = clerkCoverageIntervals(schedule,day);
      if (intervals.length && intervals.every(interval => interval.count>=1) &&
        !sundayClerkConflict({...schedule,dates:[day]})) return true;
      if (original === undefined) assigned.delete(person);
      else assigned.set(person,original);
      return false;
    });
  });
}
function clerkRestCoverageError(day) {
  return new CoverageError('Em '+formatDate(day.iso,true)+', não foi possível cobrir a folga adicional no 1º turno com um balconista do turno intermediário.');
}
function reinforceClerkClosing(schedule) {
  if (!schedule.people.some(person => person.role==='Balconista' || coversRole(person,'Balconista'))) return;
  const closingShift = shifts[1];
  for (const day of schedule.dates) {
    if (clerkSunday(day.date,schedule.mode) || staggeredLunchDay(day.date)) continue;
    let before = clerkCoverageIntervals(schedule,day);
    const weekday = cycleDay(day.date)%7<5 && !holidays.has(day.iso);
    if (!before.length || before.at(-1).count===2 || (!weekday && before.at(-1).count>2)) continue;
    const reduceClosing = before.at(-1).count>2;
    const assigned = schedule.dailyShifts.get(day.date) ?? new Map();
    schedule.dailyShifts.set(day.date,assigned);
    const candidates = schedule.people.filter(person => person.role==='Balconista' &&
      !offOn(person,day.date) && !coverageFor(schedule,person,day.date) &&
      !person.shiftOverrides?.[day.iso] && person.shift!==exceptionalShift &&
      ((assigned.get(person) ?? person.shift)===closingShift)===reduceClosing)
      .sort((a,b) => reduceClosing
        ? shiftPreferenceScore(a,closingShift)-shiftPreferenceScore(b,closingShift)
        : Number(a.shiftPreference==='split')-Number(b.shiftPreference==='split'));
    for (const person of candidates) {
      const original = assigned.get(person);
      const options = reduceClosing ? [shifts[0],shifts[2]].sort((a,b) =>
        shiftPreferenceScore(person,b)-shiftPreferenceScore(person,a) || Number(b===person.shift)-Number(a===person.shift))
        : [closingShift];
      for (const shift of options) {
        if (!canCoverShift(person,shift,day.date)) continue;
        assigned.set(person,shift);
        const after = clerkCoverageIntervals(schedule,day);
        const closingCount = after.at(-1).count;
        const closerToTarget = Math.abs(closingCount-2)<Math.abs(before.at(-1).count-2);
        const safe = closerToTarget && after.every(next => weekday ? next.count>=1 : before.every(previous =>
          next.to<=previous.from || previous.to<=next.from || next.count>=Math.min(previous.count,2)));
        if (safe) {
          before = after;
          break;
        }
        if (original===undefined) assigned.delete(person);
        else assigned.set(person,original);
      }
      if (before.at(-1).count===2) break;
    }
  }
}
// Balance opening and closing while preserving the rest of the generated schedule.
function balanceThreeTwoClerks(schedule) {
  const [opening,closing,intermediate]=shifts;
  for (const day of schedule.dates) {
    const window=coverageWindow(day);
    if (!window || continuousRoleDay(day.date,'Balconista')) continue;
    const assigned=schedule.dailyShifts.get(day.date) ?? new Map();
    const workers=schedule.people.filter(person=>!offOn(person,day.date) &&
      (coverageFor(schedule,person,day.date)?.role ?? roleOnDate(person,day.iso))==='Balconista');
    const current=person=>assigned.get(person) ?? person.shift;
    const slot=person=>staffingShift(current(person),day.date,'Balconista');
    const openingCount=workers.filter(person=>slot(person)===opening).length;
    if (openingCount<3 || workers.filter(person=>slot(person)===closing).length!==2) continue;
    const eligible=(person,target)=>!person.shiftOverrides?.[day.iso] &&
      !coverageFor(schedule,person,day.date) && !usesExceptionalShift(person,day.date) &&
      !person.blockedShifts?.includes(target) && canCoverShift(person,target,day.date);
    const candidates=(source,target)=>workers.filter(person=>current(person)===source &&
      eligible(person,target)).sort((a,b)=>
      (shiftPreferenceScore(b,target)-shiftPreferenceScore(b,source))-
      (shiftPreferenceScore(a,target)-shiftPreferenceScore(a,source)));
    const valid=()=>!firstCoverageGap(window,workers.flatMap(person=>
      coverageIntervals(schedule,person,day,'Balconista',window))) &&
      !sundayClerkConflict({...schedule,dates:[day]});
    function withMove(person,target,check) {
      const original=assigned.get(person);
      assigned.set(person,target);
      schedule.dailyShifts.set(day.date,assigned);
      if (check()) return true;
      if (original===undefined) assigned.delete(person); else assigned.set(person,original);
      return false;
    }
    if (openingCount===3) {
      // Existing rule: give closing one intermediate clerk.
      candidates(intermediate,closing).some(person=>withMove(person,closing,valid));
      continue;
    }
    // With four or more opening clerks, move one to closing and place any
    // remaining surplus in the intermediate shift, never creating extra rest.
    const closingCandidates=candidates(opening,closing);
    function moveSurplus(remaining,options,index=0) {
      if (!remaining) return valid();
      for (let i=index;i<=options.length-remaining;i++) {
        if (withMove(options[i],intermediate,()=>moveSurplus(remaining-1,options,i+1))) return true;
      }
      return false;
    }
    // Prefer 3/3; if individual constraints prevent that, still improve
    // closing and reduce the opening surplus as far as coverage allows.
    for (let surplus=openingCount-4;surplus>=0;surplus--) {
      if (closingCandidates.some(person=>withMove(person,closing,()=>
        moveSurplus(surplus,candidates(opening,intermediate))))) break;
    }
  }
}
function coverageShortages(schedule,day,workers,role) {
  if ((!schedule.allowSmallTeamShortage && sundayOff(schedule.mode,cycleDay(day.date))) || holidayClosed(day.iso) ||
      effectiveBusinessHours(cycleDay(day.date)%7,day.date).closed) return '';
  const assigned = schedule.dailyShifts.get(day.date);
  const staff = workers.filter(person => (coverageFor(schedule,person,day.date)?.role ?? person.role) === role);
  const count = Math.max(2,Math.min(4,staff.length));
  const requiredCash = cashStaffRequirement(day.date,schedule.mode,schedule.cashRelief);
  const recommendation = role==='Balconista' ? clerkFallbackCounts(day.date) : null;
  const expected = role==='Caixa'
    ? (requiredCash === null ? count : requiredCash===3 && schedule.allowTwoCash && staff.length<3 ? 2 : requiredCash)
    : clerkSunday(day.date,schedule.mode) ? Math.max(sundayClerkCounts(day.date).at(-1),staff.length)
      : recommendation?.[0] ?? (requiredCashShifts(day.date,schedule.mode) ? count : 2);
  if (continuousRoleDay(day.date,role)) return staff.length<expected ? 'Faltam '+(expected-staff.length) : '';
  if (schedule.allowSmallTeamShortage) {
    const window = coverageWindow(day);
    const gap = window && firstCoverageGap(window,staff.flatMap(person => coverageIntervals(schedule,person,day,role,window)));
    if (gap) return 'Sem cobertura: '+clockTime(gap.from)+' às '+clockTime(gap.to);
  }
  const targets = (role==='Balconista' ? clerkTargetsForDate(day.date,expected) : counterShiftTargets(expected)) ?? [];
  const gaps = shifts.slice(0,3).flatMap((shift,i) => {
    const missing = (targets[i] ?? 0)-staff.filter(person =>
      classifiedShift(assigned?.get(person) ?? person.shift,day.date,role,schedule,person)===shift).length;
    return missing>0 ? [shift+': faltam '+missing] : [];
  });
  if (role==='Balconista') {
    const closing = clerkCoverageIntervals(schedule,day).at(-1);
    if (closing && closing.count<2) gaps.push('Fechamento: '+closing.count+' de 2');
  }
  return gaps.join(' · ');
}
function scaleDisplayGroups(people) {
  const shiftOrder = [shifts[0],shifts[2],shifts[1],exceptionalShift,shifts[3]];
  const sections = [
    {title:'Balconistas',role:'Balconista',before:{title:'Farmacêutico(a)',role:pharmacistRole}},
    {title:'Caixas',role:'Caixa'},
    {title:'WhatsApp',role:'WhatsApp'},
    {title:'Entregadores',role:deliveryRole,after:{title:'Terceirizado',role:outsourcedDeliveryRole}},
    {title:generalServicesRole,role:generalServicesRole}
  ];
  return sections.flatMap(({title,role,before,after}) => {
    const subgroups = shiftOrder.map(shift => ({
      title:shift,role,shift,members:people.filter(person => person.role===role &&
        classifiedShift(person.shift,undefined,role)===shift)
    }));
    if (before) subgroups.unshift({...before,members:people.filter(person => person.role===before.role)});
    if (after) subgroups.push({...after,members:people.filter(person => person.role===after.role)});
    const populated = subgroups.filter(group => group.members.length);
    return populated.length ? [{title,section:true,members:[]},...populated] : [];
  });
}
function coverageWindow(day) {
  const {open,close,closed} = effectiveBusinessHours(cycleDay(day.date)%7,day.date);
  if (closed) return null;
  const start = minutesOfDay(open);
  const end = start+(minutesOfDay(close)-start+1440)%1440;
  return end>start ? {start,end} : null;
}
function coverageIntervals(schedule,person,day,role,{start,end},
  shift = schedule.dailyShifts.get(day.date)?.get(person) ?? person.shift) {
  const offsets = end>1440 ? [0,1440] : [0];
  return workIntervals(shiftDayTiming(shift,day.date,role,schedule,person)).flatMap(([from,to]) => offsets
    .map(offset => [Math.max(start,from+offset),Math.min(end,to+offset)])
    .filter(([left,right]) => left<right));
}
function firstCoverageGap(window,intervals) {
  let from = window.start;
  for (const [left,right] of intervals.sort((a,b) => a[0]-b[0])) {
    if (left>from) return {from,to:left};
    from = Math.max(from,right);
  }
  return from<window.end ? {from,to:window.end} : undefined;
}
// Allocate two opening and two closing clerk slots after cashier replacements.
// Preserve manual/exceptional assignments and keep the remaining workers' shifts
// where possible. This is called in weekly trials and after compensations.
function rebalanceWeekdayClerks(schedule) {
  for (const day of schedule.dates) {
    if (!strictWeekdayCoverage(day.date)) continue;
    const workers=schedule.people.filter(person=>!offOn(person,day.date) &&
      (coverageFor(schedule,person,day.date)?.role ?? roleOnDate(person,day.iso))==='Balconista');
    const assigned=schedule.dailyShifts.get(day.date) ?? new Map();
    schedule.dailyShifts.set(day.date,assigned);
    const options=workers.map(person=>{
      const current=assigned.get(person) ?? person.shift;
      const locked=person.shiftOverrides?.[day.iso] || (coverageFor(schedule,person,day.date) ? current : undefined)
        || (usesExceptionalShift(person,day.date) ? exceptionalShift : undefined);
      const choices=locked ? [locked] : [...new Set([current,person.shift,...shifts.slice(0,2),shifts[2]])]
        .filter(shift=>shifts.slice(0,3).includes(shift) && canCoverShift(person,shift,day.date));
      return {person,choices,current};
    }).sort((a,b)=>a.choices.length-b.choices.length);
    let best=null,bestCost=Infinity;
    const picked=new Map(),counts=[0,0];
    function place(index,cost) {
      if (cost>=bestCost || counts.some(n=>n+options.length-index<2)) return;
      if (index===options.length) {
        if (counts.every(n=>n>=2)) { best=new Map(picked); bestCost=cost; }
        return;
      }
      const {person,choices,current}=options[index];
      for (const shift of choices) {
        const i=shifts.slice(0,2).indexOf(staffingShift(shift,day.date,'Balconista'));
        if (i>=0) counts[i]++;
        picked.set(person,shift);
        place(index+1,cost+Number(shift!==current));
        if (i>=0) counts[i]--;
      }
    }
    place(0,0);
    if (best) for (const [person,shift] of best) assigned.set(person,shift);
  }
}
function ensureHourlyCoverage(schedule) {
  rebalanceWeekdayClerks(schedule);
  return ensureHourlyRoleCoverage(schedule,'Caixa') ?? ensureHourlyRoleCoverage(schedule,'Balconista');
}
function ensureHourlyRoleCoverage(schedule,role) {
  if (!hasCoverageRole(schedule.people,role)) return;
  for (const day of schedule.dates) {
    const window = coverageWindow(day);
    if (!window) continue;
    const workers = schedule.people.filter(person => !offOn(person,day.date) &&
      (coverageFor(schedule,person,day.date)?.role ?? person.role)===role);
    const assigned = schedule.dailyShifts.get(day.date) ?? new Map();
    if (staggeredLunchDay(day.date) && workers.length===1) continue;
    if (role==='Caixa' && workers.length===2 && !staggeredLunchDay(day.date)) {
      const order = [...workers].sort((a,b) =>
        Number(staffingShift(assigned.get(b) ?? b.shift,day.date,role)===shifts[0])-Number(staffingShift(assigned.get(a) ?? a.shift,day.date,role)===shifts[0]));
      const pairs = [order,[order[1],order[0]]].filter(pair => pair.every((person,index) => {
        const wanted = actualShiftForSlot(person,shifts[index],day.date,role);
        if (!wanted) return false;
        const fixed = person.shiftOverrides?.[day.iso] ||
          (coverageFor(schedule,person,day.date) ? assigned.get(person) : undefined);
        return fixed ? fixed===wanted : canCoverShift(person,wanted,day.date);
      }));
      if (!pairs.length) return {role,day,twoCashShifts:true};
      let uncovered;
      const fit = pairs.find(pair => {
        const gap = firstCoverageGap(window,pair.flatMap((person,index) =>
          coverageIntervals(schedule,person,day,role,window,actualShiftForSlot(person,shifts[index],day.date,role))));
        if (gap) uncovered ??= gap;
        return !gap;
      });
      if (!fit) return {role,day,...uncovered};
      fit.forEach((person,index) => assigned.set(person,actualShiftForSlot(person,shifts[index],day.date,role)));
      schedule.dailyShifts.set(day.date,assigned);
      continue;
    }
    const gap = firstCoverageGap(window,workers.flatMap(person => coverageIntervals(schedule,person,day,role,window)));
    if (!gap) continue;

    // Keep manual shifts and relief placements. Try other compatible shifts when the existing ones leave a gap.
    const options = workers.map(person => {
      const current = assigned.get(person) ?? person.shift;
      const fixed = (role==='Balconista' && clerkSunday(day.date,schedule.mode)) ||
        person.shiftOverrides?.[day.iso] || coverageFor(schedule,person,day.date) ||
        usesExceptionalShift(person,day.date);
      const choices = fixed ? [current] : [...new Set([current,...shifts.slice(0,3)])]
        .filter(shift => canCoverShift(person,shift,day.date));
      return choices.map(shift => ({
        person,shift,intervals:coverageIntervals(schedule,person,day,role,window,shift)
      }));
    });
    const plan = new Map();
    function cover(intervals) {
      const uncovered = firstCoverageGap(window,intervals);
      if (!uncovered) return true;
      for (const choices of options) for (const choice of choices) {
        if (plan.has(choice.person) || !choice.intervals.some(([left,right]) =>
          left<=uncovered.from && right>uncovered.from)) continue;
        plan.set(choice.person,choice.shift);
        if (cover([...intervals,...choice.intervals])) return true;
        plan.delete(choice.person);
      }
      return false;
    }
    if (!cover([])) return {role,day,...gap};
    for (const [person,shift] of plan) assigned.set(person,shift);
    schedule.dailyShifts.set(day.date,assigned);
  }
}
function hourlyCoverageError({role,day,from,to,twoCashShifts}) {
  if (twoCashShifts) return new CashCoverageError('Em '+formatDate(day.iso,true)+
    ', os dois caixas disponíveis precisam trabalhar um no 1º turno e outro no 2º. Confira os turnos definidos por data e as restrições individuais.');
  const label = role==='Caixa' ? 'caixa' : 'balconista';
  return new CoverageError('Em '+formatDate(day.iso,true)+', faltaria '+label+' de '+
    clockTime(from)+' às '+clockTime(to)+'. É necessário manter pelo menos um '+label+' durante todo o expediente.');
}
function hasWhatsappTeam(schedule) {
  return schedule.people.some(person => person.role==='WhatsApp' ||
    schedule.dates.some(day => person.roleOverrides?.[day.iso]==='WhatsApp'));
}
function assignCoverageSupport(schedule) {
  schedule.whatsappSupport = new Map();
  schedule.counterSupport = new Map();
  if (!hasWhatsappTeam(schedule)) return;
  const minutesAssigned = new Map();
  for (const day of schedule.dates) {
    const window = coverageWindow(day);
    if (!window) continue;
    const workers = schedule.people.flatMap(person => {
      if (offOn(person,day.date)) return [];
      const coverage = coverageFor(schedule,person,day.date);
      const role = coverage?.role ?? person.role;
      if (role!=='Balconista' && role!=='WhatsApp' && role!==pharmacistRole) return [];
      return [{person,role,canCover:role==='Balconista' && !coverage && !person.noWhatsappSupport,
        intervals:coverageIntervals(schedule,person,day,role,window)}];
    });
    const points = [...new Set(workers.flatMap(worker => worker.intervals.flat()))].sort((a,b) => a-b);
    const whatsappAssignments = new Map();
    const counterAssignments = new Map();
    let previous;
    for (let i=0;i+1<points.length;i++) {
      const from = points[i];
      const to = points[i+1];
      const active = workers.filter(worker => worker.intervals.some(([start,end]) => start<=from && to<=end));
      const clerks = active.filter(worker => worker.role==='Balconista');
      const counterCoverage = active.filter(worker => worker.role!=='WhatsApp').length;
      const whatsappCoverage = active.length-counterCoverage;
      const toCounter = whatsappCoverage===3 && counterCoverage===1;
      const toWhatsapp = clerks.length>1 && counterCoverage>3 && whatsappCoverage<3;
      if (!toCounter && !toWhatsapp) { previous=undefined; continue; }
      const eligible = toCounter ? active.filter(worker => worker.role==='WhatsApp')
        : clerks.filter(worker => worker.canCover);
      const assignments = toCounter ? counterAssignments : whatsappAssignments;
      const choice = eligible.find(worker => worker.person===previous) ??
        eligible.reduce((best,worker) => !best || (minutesAssigned.get(worker.person) ?? 0)<
          (minutesAssigned.get(best.person) ?? 0) ? worker : best,undefined);
      if (!choice) { previous=undefined; continue; }
      const person = choice.person;
      previous = person;
      if (!assignments.has(person)) assignments.set(person,[]);
      const intervals = assignments.get(person);
      if (intervals.at(-1)?.[1]===from) intervals.at(-1)[1] = to;
      else intervals.push([from,to]);
      minutesAssigned.set(person,(minutesAssigned.get(person) ?? 0)+to-from);
    }
    if (whatsappAssignments.size) schedule.whatsappSupport.set(day.date,whatsappAssignments);
    if (counterAssignments.size) schedule.counterSupport.set(day.date,counterAssignments);
  }
}
function coverageSupportLabel(schedule,person,date) {
  if (!hasWhatsappTeam(schedule)) return '';
  return [[schedule.whatsappSupport,'Apoio WhatsApp'],[schedule.counterSupport,'Apoio balcão']]
    .flatMap(([support,label]) => {
      const intervals = support?.get(date)?.get(person);
      return intervals?.length ? [label+': '+intervals.map(([from,to]) =>
        clockTime(from)+' às '+clockTime(to)).join(' / ')] : [];
    }).join(' · ');
}
function medicalCoveragePreview(schedule,day) {
  const key = (name,role) => JSON.stringify([name,role]);
  const rows = Map.groupBy(teamRows(),row => key(row.querySelector('[data-field="name"]').value.trim(),
    row.querySelector('[data-field="role"]').value));
  return new Set(schedule.people.filter(person => {
    const row = rows.get(key(person.name,person.role))?.shift();
    return row && medicalDatesByRow.get(row).selected.has(day.iso) && !onMedicalLeave(person,day.iso);
  }));
}
function hourlyCoverage(schedule,day,medicalPreview) {
  const window = coverageWindow(day);
  if (!window) return null;
  const {start,end} = window;
  const hasWhatsapp = hasWhatsappTeam(schedule);
  const support = hasWhatsapp ? schedule.whatsappSupport?.get(day.date) : undefined;
  const counterSupport = hasWhatsapp ? schedule.counterSupport?.get(day.date) : undefined;
  const counts = new Map(teamRoles.filter(([role]) => role!==outsourcedDeliveryRole &&
    (role==='WhatsApp' ? hasWhatsapp : role==='Balconista' && counterSupport?.size ||
      schedule.people.some(person => roleOnDate(person,day.iso)===role || person.role===role || coversRole(person,role) ||
        (role===deliveryRole && person.role===outsourcedDeliveryRole)))).map(([role,label]) => [role,{label,changes:new Map()}]));
  function adjust(role,from,to,amount) {
    const {changes} = counts.get(role);
    changes.set(from,(changes.get(from) ?? 0)+amount);
    changes.set(to,(changes.get(to) ?? 0)-amount);
  }
  let missing = 0;
  for (const person of schedule.people) {
    if (medicalPreview?.has(person) || offOn(person,day.date)) continue;
    const role = coverageFor(schedule,person,day.date)?.role ?? person.role;
    if (!counts.has(role)) continue;
    const intervals = coverageIntervals(schedule,person,day,role,window);
    if (!intervals.length) missing++;
    for (const [from,to] of intervals) adjust(role,from,to,1);
  }
  for (const [moves,origin,destination] of [
    [support,'Balconista','WhatsApp'],[counterSupport,'WhatsApp','Balconista']
  ]) {
    for (const [person,intervals] of moves ?? []) {
      if (medicalPreview?.has(person)) continue;
      for (const [from,to] of intervals) {
        adjust(origin,from,to,-1);
        adjust(destination,from,to,1);
      }
    }
  }
  const series = [...counts].map(([role,{label,changes}]) => {
    const points = [...new Set([start,end,...[...changes].filter(([,delta]) => delta).map(([time]) => time)])].sort((a,b) => a-b);
    let count = 0;
    const intervals = points.slice(0,-1).map((from,index) => {
      count += changes.get(from) ?? 0;
      return {from,to:points[index+1],count};
    });
    return {role,label,intervals};
  });
  return {start,end,series,missing};
}
function coverageColumns(series) {
  const starts = [...new Set(series.flatMap(({intervals}) => intervals.map(({from}) => from)))].sort((a,b) => a-b);
  const end = series[0]?.intervals.at(-1)?.to;
  return starts.map((from,index) => ({from,to:starts[index+1] ?? end}));
}
function renderHourlyCoverage(schedule,day,medicalPreview) {
  const chart = byId('coverage-chart');
  const note = byId('coverage-note');
  const legend = byId('coverage-legend');
  chart.replaceChildren();
  const coverage = hourlyCoverage(schedule,day,medicalPreview);
  chart.hidden = !coverage?.series.length;
  legend.hidden = true;
  if (!coverage) {
    note.textContent = 'Sem expediente nesta data.';
    return;
  }
  const {series,missing} = coverage;
  const pharmacistIndex = series.findIndex(({role}) => role===pharmacistRole);
  if (pharmacistIndex>=0) {
    const [pharmacist] = series.splice(pharmacistIndex,1);
    const clerkIndex = series.findIndex(({role}) => role==='Balconista');
    series.splice(clerkIndex+1,0,pharmacist);
  }
  const unavailable = missing ? (missing===1 ? '1 pessoa escalada sem horário disponível.' : missing+' pessoas escaladas sem horário disponível.') : '';
  const preview = medicalPreview?.size ? 'Simulação de cobertura com os atestados marcados.' : '';
  note.textContent = [preview,unavailable].filter(Boolean).join(' ');
  if (!series.length) return;

  const columns = coverageColumns(series);
  const table = document.createElement('table');
  table.setAttribute('aria-label','Pessoas trabalhando por função e faixa de horário');
  const header = table.createTHead().insertRow();
  const addHeader = (row,label,scope) => {
    const cell = document.createElement('th');
    cell.scope = scope;
    cell.textContent = label;
    row.append(cell);
    return cell;
  };
  addHeader(header,'Horário','col');
  for (const {role,label} of series) addHeader(header,label,'col').dataset.role = role;
  const body = table.createTBody();
  const indexes = series.map(() => 0);
  for (const {from,to} of columns) {
    const row = body.insertRow();
    const time = addHeader(row,clockTime(from),'row');
    const until = document.createElement('small');
    until.textContent = 'até '+clockTime(to);
    time.append(until);
    for (const [column,{role,label,intervals}] of series.entries()) {
      while (from>=intervals[indexes[column]].to) indexes[column]++;
      const {count} = intervals[indexes[column]];
      const cell = row.insertCell();
      cell.dataset.role = role;
      cell.textContent = count;
      cell.title = label+' · '+clockTime(from)+'–'+clockTime(to)+' · '+count+
        (count===1 ? ' pessoa trabalhando' : ' pessoas trabalhando');
      if (!count) {
        cell.className = 'coverage-zero';
        legend.hidden = false;
      }
    }
  }
  chart.append(table);
}
function render() {
  const {start,end,people,dates,holidays:marked} = result;
  byId('title').textContent = start===end
    ? 'Escala de '+formatDate(start,true)
    : 'Escala de '+formatDate(start,true)+' a '+formatDate(end,true);
  const table = document.createElement('table');
  const header = table.createTHead().insertRow();
  const column = (label, className='') => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.className = className;
    th.textContent = label;
    header.append(th);
    return th;
  };
  column('Colaborador');
  dates.forEach(date => {
    const holiday = marked.has(date.iso);
    const style = holiday ? (date.label==='Sáb' ? 'saturday holiday' : 'holiday')
      : date.label==='Sáb' ? 'saturday' : date.label==='Dom' ? 'sunday' : 'ordinary-day';
    const headerCell = column(date.heading+' '+date.label+(holiday ? ' · Feriado' : ''),style);
    const hours = businessHoursLabel(date.date);
    if (hours) {
      const time = document.createElement('span');
      time.className = 'shift-time-label';
      time.textContent = hours;
      headerCell.append(time);
    }
  });
  column('Trabalho');
  column('Folgas');
  column('Sábados de folga');
  column('Domingos de folga');
  column('Férias');
  column('Atestados');
  column('Feriados de folga');
  const groups = scaleDisplayGroups(people);
  let body;
  for (const {title,role,shift,members,section} of groups) {
    if (section) body = table.createTBody();
    const divider = body.insertRow();
    divider.className = section ? 'shift-group scale-role-group' : 'shift-group scale-shift-group';
    const label = document.createElement('th');
    label.scope = section ? 'rowgroup' : 'row';
    label.textContent = title;
    const groupHours = shift ? [...new Set(members.map(person => shiftHoursLabel(person.shift,undefined,role)))]: [];
    const hours = groupHours.length===1 ? groupHours[0] : '';
    if (hours) {
      const time = document.createElement('span');
      time.className = 'shift-time-label';
      time.textContent = hours;
      label.append(time);
    }
    divider.append(label);
    for (let i=0;i<dates.length+7;i++) divider.insertCell();
    for (const person of members) {
      const row = body.insertRow();
      const name = document.createElement('th');
      name.scope = 'row';
      name.textContent = person.name;
      const role = document.createElement('span');
      role.className = 'role';
      role.textContent = person.role+(person.reliefRole ? ' · Folguista de '+person.reliefRole : '');
      name.append(role);
      row.append(name);
      dates.forEach(date => {
        const off = offOn(person,date.date);
        const holiday = person.compensations.get(date.date);
        const cell = row.insertCell();
        const mandatory = person.markedOff.has(date.iso);
        const pending = pendingRestOn(person,date.iso);
        const vacation = onVacation(person,date.iso);
        const medical = onMedicalLeave(person,date.iso);
        const holidayOff = additionalHolidayOff(person,date.iso,date.date);
        const noDuty = off && person.role===outsourcedDeliveryRole;
        cell.textContent = medical ? 'Atestado' : vacation ? 'Férias' : pending ? 'FP' : noDuty ? 'Sem expediente' : holidayOff ? 'F(Feriado)' : holiday ? 'FC' : mandatory ? 'FA' : off ? 'F' : 'T';
        cell.setAttribute('aria-label',medical ? 'Atestado' : vacation ? 'Férias' : pending ? 'Folga pendente' : noDuty ? 'Sem expediente' : holidayOff ? 'Feriado sem expediente' : holiday ? 'Folga compensatória pelo feriado de '+formatDate(holiday,true) : mandatory ? 'Folga agendada' : off ? 'Folga' : 'Trabalho');
        cell.className = medical || vacation ? 'vacation' : holidayOff ? 'holiday-day-off' : holiday ? 'comp' : noDuty ? '' : (mandatory || pending) ? 'mandatory' : off ? 'off' : '';
        if (holiday) {
          const origin = document.createElement('small');
          origin.textContent = 'Feriado '+formatDate(holiday,true);
          cell.append(origin);
        }
        const assignment = dailyAssignment(person,date.date);
        const effectiveShift = assignment ?? person.shift;
        const roleWorked = dailyRole(person,date.date);
        const timing = off ? null : shiftDayTiming(effectiveShift,date.date,roleWorked,result,person);
        if (!off) {
          const assigned = classifiedShift(effectiveShift,date.date,roleWorked,result,person,timing);
          const hours = shiftHoursLabel(effectiveShift,date.date,roleWorked,result,person) || 'Horário não cadastrado';
          cell.className = 'weekend-shift';
          cell.setAttribute('aria-label','Trabalho no '+assigned+(hours ? ', '+hours : ''));
          const shiftLabel = document.createElement('small');
          shiftLabel.textContent = assigned+(roleWorked!==pharmacistRole && person.shiftOverrides?.[date.iso]===effectiveShift ? ' · Definido' : '');
          cell.append(shiftLabel);
          const coverage = coverageFor(result,person,date.date);
          if (coverage) {
            const tag = document.createElement('small');
            tag.className = 'coverage-tag';
            tag.textContent = coverage.manual ? 'Apoio · '+coverage.role : 'Cobre '+coverage.role+' · '+coverage.name;
            cell.append(tag);
            cell.setAttribute('aria-label','Trabalho no '+assigned+', '+
              (coverage.manual ? 'apoio na função '+coverage.role : 'cobrindo '+coverage.name+' na função '+coverage.role)+(hours ? ', '+hours : ''));
          }
          const time = document.createElement('small');
          time.className = 'weekend-time';
          time.textContent = hours;
          cell.append(time);
          const support = coverageSupportLabel(result,person,date.date);
          if (support) {
            const tag = document.createElement('small');
            tag.className = 'coverage-tag';
            tag.textContent = support;
            cell.append(tag);
            cell.setAttribute('aria-label',cell.getAttribute('aria-label')+', '+support);
          }
          const adjustment = timing && shiftAdjustmentNote(timing);
          if (adjustment) {
            const note = document.createElement('small');
            note.className = 'adjusted-hours-note';
            note.textContent = adjustment;
            cell.append(note);
          }
        }
      });
      const off = countDaysOff(person,dates);
      row.insertCell().textContent = dates.length-off.total-off.vacation-off.medical-off.holiday-off.noDuty;
      row.insertCell().textContent = off.total;
      row.insertCell().textContent = off.saturday;
      row.insertCell().textContent = off.sunday;
      row.insertCell().textContent = off.vacation;
      row.insertCell().textContent = off.medical;
      row.insertCell().textContent = off.holiday;
    }
  }
  const footer = table.createTFoot();
  const cash = people.filter(person => person.role === 'Caixa');
  const workersByDate = dates.map(({date}) => people.filter(person => !offOn(person,date)));
  function addFooterCount(label,counts,style='') {
    const row = footer.insertRow();
    row.className = ['shift-count',style].filter(Boolean).join(' ');
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = label;
    row.append(heading);
    counts.forEach(count => {
      const cell = row.insertCell();
      cell.textContent = count;
      if (style==='coverage-alert' && count) cell.classList.add('coverage-shortage');
    });
    row.insertCell().colSpan = 7;
  }
  const whatsappCount = people.filter(person => person.role==='WhatsApp').length;
  const pharmacistCount = people.filter(person => person.role===pharmacistRole).length;
  const hasWhatsapp = hasWhatsappTeam(result);
  const hasPharmacist = people.some(person => person.role===pharmacistRole ||
    dates.some(day => person.roleOverrides?.[day.iso]===pharmacistRole));
  const footerRoles = ['Balconista','WhatsApp','Caixa'].filter(role=>hasCoverageRole(people,role));
  for (const role of footerRoles) {
    if (role === 'WhatsApp' && !hasWhatsapp) continue;
    const label = teamRoles.find(([value]) => value===role)[1];
    [...shifts.slice(0,3),exceptionalShift].forEach((shift,i) => {
      const counts = workersByDate.map((workers,d) => workers.filter(person =>
        dailyRole(person,dates[d].date) === role &&
        classifiedShift(dailyAssignment(person,dates[d].date) ?? person.shift,dates[d].date,role,result,person)===shift
      ).length);
      if (shift!==exceptionalShift || counts.some(Boolean)) addFooterCount(label+' · '+shift,counts,i===0 ? 'shift-count-start' : '');
    });
    if (role===footerRoles[0] && hasPharmacist) {
      const pharmacyCounts = workersByDate.map((workers,d) =>
        workers.filter(person => dailyRole(person,dates[d].date) === pharmacistRole).length
      );
      addFooterCount('Farmacêuticos(as) trabalhando',pharmacyCounts);
    }
  }
  for (const [role,label] of [[generalServicesRole,'Serviços gerais trabalhando'],['Caixa','Caixas trabalhando'],['Balconista','Balconistas trabalhando']]) {
    if (hasCoverageRole(people,role)) addFooterCount(label,workersByDate.map((workers,d) => workers.filter(person => dailyRole(person,dates[d].date)===role).length),'shift-count-total');
  }
  if (hasPharmacist && !footerRoles.length) addFooterCount('Farmacêuticos(as) trabalhando',workersByDate.map((workers,d)=>workers.filter(person=>dailyRole(person,dates[d].date)===pharmacistRole).length),'shift-count-total');
  if (hasWhatsapp) addFooterCount('WhatsApp trabalhando',workersByDate.map((workers,d) => workers.filter(person => dailyRole(person,dates[d].date) === 'WhatsApp').length),'shift-count-total');
  if (people.some(person => person.role===deliveryRole || person.role===outsourcedDeliveryRole || coversRole(person,deliveryRole) ||
      dates.some(day => person.roleOverrides?.[day.iso]===deliveryRole))) {
    const deliveryCounts = workersByDate.map((workers,d) =>
      workers.filter(person => dailyRole(person,dates[d].date) === deliveryRole).length
    );
    addFooterCount('Entregadores trabalhando',deliveryCounts,'shift-count-total');
  }
  for (const role of ['Balconista','Caixa'].filter(role=>hasCoverageRole(people,role))) {
    const label = teamRoles.find(([value]) => value===role)[1];
    const gaps = dates.map((day,i) => coverageShortages(result,day,workersByDate[i],role));
    if (gaps.some(Boolean)) addFooterCount('Desfalque · '+label,gaps,'coverage-alert');
  }
  colorDayColumns(table,dates,marked);
  byId('grid').replaceChildren(table);
  const counts = [[people.length,'funcionário','funcionários']];
  for (const [role,singular,plural] of [['Balconista','balconista','balconistas'],['Caixa','caixa','caixas'],[deliveryRole,'entregador','entregadores'],[generalServicesRole,'profissional de serviços gerais','profissionais de serviços gerais']]) {
    const count=people.filter(person=>person.role===role).length;
    if (count) counts.push([count,singular,plural]);
  }
  if (whatsappCount) counts.push([whatsappCount,'atendente de WhatsApp','atendentes de WhatsApp']);
  if (pharmacistCount) counts.push([pharmacistCount,'farmacêutico(a)','farmacêuticos(as)']);
  const labels = counts.map(([count,singular,plural]) => count+' '+(count===1 ? singular : plural));
  labels.push('T = Trabalho','F = Folga','FA = Folga agendada','FP = Folga pendente','FC = Folga compensatória','F(Feriado) = Feriado sem expediente');
  const pending = result.pendingCompensations ?? [];
  const legacyNotices = result.notices ?? [];
  const pendingCount = pending.length+legacyNotices.length;
  labels.push(pendingCount+(pendingCount===1 ? ' compensação em aberto' : ' compensações em aberto'));
  byId('summary').replaceChildren(...labels.map(label=>{
    const span = document.createElement('span');
    span.textContent = label;
    return span;
  }));
  const notices = byId('comp-notices');
  byId('comp-alert').hidden = !pending.some(item => item.expired);
  byId('comp-open').hidden = pendingCount===0;
  notices.replaceChildren(...[...pending.map(({name,holiday,due,expired}) =>
    name+' · feriado de '+formatDate(holiday)+' · prazo '+formatDate(due)+
    (expired ? ' · prazo sem compensação' : ' · levada para a próxima escala')
  ),...legacyNotices].map(message => {
    const item = document.createElement('li');
    item.textContent = message;
    return item;
  }));
  const sundayFallbacks = clerkRecommendations.sunday==='2-2' ? dates.filter((day,index) =>
    clerkSunday(day.date,result.mode) && workersByDate[index].filter(person =>
      (coverageFor(result,person,day.date)?.role ?? person.role)==='Balconista').length===3) : [];
  byId('status').textContent = sundayFallbacks.length
    ? 'Cobertura de balcão 1–1–1 aplicada em '+sundayFallbacks.map(day => formatDate(day.iso,true)).join(', ')+'.'
    : cash.length === 1 ? 'Nos dias de folga do único caixa, a escala fica sem cobertura de caixa.' : 'As linhas ficam no turno fixo de cada funcionário. As células e os contadores mostram o turno efetivo quando houver mudança de turno, redistribuição por função ou sorteio de fim de semana.';
}
function pdfText(value) {
  const punctuation = {'–':150,'—':151,'‘':145,'’':146,'“':147,'”':148,'…':133};
  return Array.from(String(value).normalize('NFC'),character => {
    const code = character.codePointAt(0);
    const byte = punctuation[character] ?? (code >= 32 && code <= 255 ? code : 63);
    return byte.toString(16).padStart(2,'0');
  }).join('');
}
function scheduleDayDescription(schedule,person,day,includeRole = false) {
  const holiday = person.compensations.get(day.date);
  let description;
  if (onMedicalLeave(person,day.iso)) description = 'Atestado';
  else if (onVacation(person,day.iso)) description = 'Férias';
  else if (pendingRestOn(person,day.iso)) description = 'Folga pendente';
  else if (person.role===outsourcedDeliveryRole && offOn(person,day.date)) description = 'Sem expediente';
  else if (schedule.holidays.has(day.iso) && offOn(person,day.date)) description = 'Folga (Feriado)';
  else if (holiday) description = 'Folga compensatória — feriado de '+formatDate(holiday,true);
  else if (person.markedOff.has(day.iso) || offOn(person,day.date)) description = 'Folga';
  else {
    const shift = schedule.dailyShifts.get(day.date)?.get(person) ?? person.shift;
    const coverage = coverageFor(schedule,person,day.date);
    const roleWorked = coverage?.role ?? person.role;
    const hideShiftLabel = person.role===generalServicesRole ||
      reducedClerkHours(effectiveBusinessHours(cycleDay(day.date)%7,day.date)) || staggeredLunchDay(day.date);
    const label = roleWorked===pharmacistRole ? pharmacistRole : hideShiftLabel ? '' : classifiedShift(shift,day.date,roleWorked,schedule,person);
    const rolePrefix = includeRole && person.role!==label ? person.role+' · ' : '';
    description = rolePrefix+(label ? label+'  |  ' : '')+
      (shiftHoursLabel(shift,day.date,roleWorked,schedule,person) || 'Horário não cadastrado');
    if (schedule.holidays.has(day.iso)) description += ' (Plantão de feriado)';
    const adjustment = shiftAdjustmentNote(shiftDayTiming(shift,day.date,roleWorked,schedule,person));
    if (adjustment) description += ' · '+adjustment;
    if (coverage) description += (coverage.manual ? ' · Apoio em ' : ' · Cobre ')+coverage.role;
    const support = coverageSupportLabel(schedule,person,day.date);
    if (support) description += ' · '+support;
  }
  return description;
}
function wrapExportName(name,width,measure) {
  const lines = [];
  let line = '';
  for (const word of name.split(/\s+/)) {
    const combined = line ? line+' '+word : word;
    if (measure(combined)<=width) {
      line = combined;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const character of word) {
      if (line && measure(line+character)>width) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}
const exportHoursNotice = 'Os horários podem sofrer alterações sem aviso prévio';
function exportPageLayout(dayCount) {
  const margin = 24;
  const perPage = dayCount<=7 ? 4 : dayCount<=14 ? 2 : 1;
  const blockHeight = (842-2*margin)/perPage;
  const rowHeight = Math.min(18,(blockHeight-66)/Math.max(1,dayCount));
  return {margin,perPage,blockHeight,rowHeight};
}
function exportHoursHeading() {
  return activeTab.name+' · Horário trabalhado ou folga';
}
function makeSchedulePdf(schedule) {
  const pages = [];
  const {margin,perPage,blockHeight,rowHeight} = exportPageLayout(schedule.dates.length);
  const rowFont = Math.min(9,rowHeight*0.68);
  const tableLeft = 132;
  const right = 571;
  const details = 232;
  const canvas = document.createElement('canvas').getContext('2d');
  function textWidth(value,size,bold) {
    if (!canvas) return Array.from(value).length*size;
    canvas.font = (bold ? 'bold ' : '')+size+'px Arial, sans-serif';
    return canvas.measureText(value).width*1.04;
  }
  for (const [personIndex,person] of schedule.people.entries()) {
    const position = personIndex%perPage;
    if (position===0) pages.push([]);
    const commands = pages.at(-1);
    const offset = position*blockHeight;
    const firstRow = 770-offset;
    if (position>0) {
      const divider = (842-margin-offset).toFixed(3);
      commands.push('0.42 0.53 0.49 RG 0.8 w '+margin+' '+divider+' m '+right+' '+divider+' l S');
    }
    function text(value,x,baseline,size,bold=false) {
      const scale = Math.min(100,100*(right-x)/Math.max(1,textWidth(value,size,bold)));
      commands.push('0.09 0.18 0.16 rg BT /'+(bold?'F2':'F1')+' '+size.toFixed(3)+' Tf '+scale.toFixed(3)+' Tz 1 0 0 1 '+x+' '+baseline.toFixed(3)+' Tm <'+pdfText(value)+'> Tj ET');
    }
    text(exportHoursNotice,tableLeft+4,804-offset,9);
    wrapExportName(person.name,tableLeft-margin-10,line => textWidth(line,rowFont,true)).forEach((line,index) =>
      text(line,margin,810-offset-index*(rowFont+3),rowFont,true)
    );
    commands.push('0.88 0.93 0.90 rg '+tableLeft+' '+(781-offset)+' '+(right-tableLeft)+' 17 re f');
    text('Data',tableLeft+4,787-offset,9,true);
    text(exportHoursHeading(),details,787-offset,9,true);
    for (const [index,day] of schedule.dates.entries()) {
      const y = firstRow-index*rowHeight;
      const description = scheduleDayDescription(schedule,person,day,true);
      text(formatDate(day.iso,true)+' · '+day.label,tableLeft+4,y,rowFont);
      text(description,details,y,rowFont);
      const line = (y-rowHeight*0.24).toFixed(3);
      commands.push('0.87 0.91 0.89 RG 0.35 w '+tableLeft+' '+line+' m '+right+' '+line+' l S');
    }
    text(exportHoursNotice,tableLeft+4,firstRow-Math.max(0,schedule.dates.length-1)*rowHeight-rowHeight*0.24-10,9);
  }

  return assemblePdf(pages,595,842);
}
function assemblePdf(pages,width,height) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i) => (5+2*i)+' 0 R').join(' ')+'] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  ];
  pages.forEach((commands,i) => {
    const stream = commands.join('\n')+'\n';
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+width+' '+height+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents '+(6+2*i)+' 0 R >>');
    objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
  });
  // Text is hex-encoded above, so character counts here are PDF byte offsets.
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object,i) => {
    const offset = pdf.length;
    pdf += (i+1)+' 0 obj\n'+object+'\nendobj\n';
    return offset;
  });
  const xref = pdf.length;
  pdf += 'xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n';
  pdf += offsets.map(offset => String(offset).padStart(10,'0')+' 00000 n \n').join('');
  return pdf+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
}
function pdfTablePage(title,subtitle,width,height,headers,columnWidths,rows,rowHeight,compact=false) {
  const commands = [];
  const margin = 24;
  const canvas = document.createElement('canvas').getContext('2d');
  function text(value,x,y,size,width,bold=false,lines=1,lineGap=2) {
    const measure = value => {
      if (!canvas) return Array.from(value).length*size*.55;
      canvas.font = (bold ? 'bold ' : '')+size+'px Arial, sans-serif';
      return canvas.measureText(value).width*1.04;
    };
    const wrapped = lines>1 ? wrapExportName(value,width,measure) : [value];
    const visible = wrapped.length>lines ? [...wrapped.slice(0,lines-1),wrapped.slice(lines-1).join(' ')] : wrapped;
    visible.forEach((line,index) => {
      const scale = Math.min(100,width*100/Math.max(1,measure(line)));
      commands.push('0.09 0.18 0.16 rg BT /'+(bold?'F2':'F1')+' '+size+' Tf '+scale.toFixed(3)+
        ' Tz 1 0 0 1 '+x.toFixed(2)+' '+(y-index*(size+lineGap)).toFixed(2)+' Tm <'+pdfText(line)+'> Tj ET');
    });
  }
  text(title,margin,height-34,17,width-2*margin,true);
  text(subtitle,margin,height-52,10,width-2*margin);
  function row(cells,top,depth,heading) {
    let x = margin;
    for (const [index,cell] of cells.entries()) {
      const w = columnWidths[index];
      const color = cell.color ?? (heading ? '0.88 0.93 0.90' : '1 1 1');
      commands.push(color+' rg '+x.toFixed(2)+' '+(top-depth)+' '+w.toFixed(2)+' '+depth+' re f');
      commands.push('0.84 0.89 0.86 RG 0.4 w '+x.toFixed(2)+' '+(top-depth)+' '+w.toFixed(2)+' '+depth+' re S');
      const size = heading ? 9 : compact ? Math.min(7.5,Math.max(.5,(depth-3)/2.4)) : Math.min(8,depth-4);
      const baseline = compact ? Math.min(depth-1,size+1.5) : Math.min(12,depth-2);
      const lineGap = compact ? 1 : 2;
      const lines = compact ? Math.max(1,1+Math.floor((depth-baseline-1.5)/(size+lineGap))) : Math.floor((depth-2)/10);
      text(cell.text,x+5,top-baseline,size,w-10,heading||index===0,lines,lineGap);
      x += w;
    }
  }
  row(headers,height-64,24,true);
  rows.forEach((cells,index) => row(cells,height-88-index*rowHeight,rowHeight,false));
  return commands;
}
// Each calendar week starts on Sunday, even if the selected period starts midweek.
function exportScheduleWeeks(dates) {
  const weeks = new Map();
  for (const day of dates) {
    const sunday = sundayWeekStart(day.date);
    if (!weeks.has(sunday)) weeks.set(sunday,[]);
    weeks.get(sunday).push(day);
  }
  return [...weeks.values()];
}
function makeVisualSchedulePdf(schedule) {
  const width = 842;
  const height = 595;
  const pages = [];
  const people = scaleDisplayGroups(schedule.people).flatMap(({members}) =>
    members.slice().sort((a,b) => a.name.localeCompare(b.name,'pt-BR',{numeric:true})));
  // Keep the complete team together on one A4 landscape sheet per calendar week.
  const rowHeight = Math.min(52,(height-112)/Math.max(1,people.length));
  for (const dates of exportScheduleWeeks(schedule.dates)) {
    const colors = dates.map(day => schedule.holidays.has(day.iso) ? '0.99 0.88 0.88'
      : day.label==='Sáb' ? '0.89 0.94 0.99' : day.label==='Dom' ? '1 0.96 0.81' : undefined);
    const headers = [{text:'Funcionário'},...dates.map((day,index) =>
      ({text:formatDate(day.iso,true)+' · '+day.label,color:colors[index]}))];
    const widths = [138,...dates.map(() => (width-48-138)/dates.length)];
    const rows = people.map(person => [
      {text:person.name+' · '+person.role},
      ...dates.map((day,index) => ({text:scheduleDayDescription(schedule,person,day,false),color:colors[index]}))
    ]);
    pages.push(pdfTablePage(activeTab.name+' · Grade',
      formatDate(dates[0].iso,true)+' a '+formatDate(dates.at(-1).iso,true),width,height,headers,widths,rows,rowHeight,true));
  }
  return assemblePdf(pages,width,height);
}
function makeCoveragePdf(schedule) {
  const width = 595;
  const height = 842;
  const pages = [];
  for (const day of schedule.dates) {
    const coverage = hourlyCoverage(schedule,day);
    const series = coverage?.series ?? [];
    const pharmacist = series.find(({role}) => role===pharmacistRole);
    if (pharmacist) {
      series.splice(series.indexOf(pharmacist),1);
      series.splice(series.findIndex(({role}) => role==='Balconista')+1,0,pharmacist);
    }
    const headers = [{text:'Horário'},...series.map(({label}) => ({text:label}))];
    const widths = series.length ? [110,...series.map(() => (width-48-110)/series.length)] : [width-48];
    const rows = series.length ? coverageColumns(series).map(({from,to}) => [
      {text:clockTime(from)+' às '+clockTime(to)},
      ...series.map(({intervals}) => {
        const count = intervals.find(interval => interval.from<=from && from<interval.to).count;
        return {text:String(count),color:count===0 ? '0.99 0.88 0.85' : undefined};
      })
    ]) : [[{text:coverage ? 'Nenhuma função cadastrada.' : 'Sem expediente nesta data.'}]];
    for (let index=0;index<rows.length;index+=33) {
      pages.push(pdfTablePage(activeTab.name+' · Cobertura por horário',
        formatDate(day.iso,true)+' · '+day.label,width,height,headers,widths,rows.slice(index,index+33),22));
    }
  }
  return assemblePdf(pages,width,height);
}
function exportTabName() {
  return activeTab.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'escala';
}
function previewPdf() {
  if (!result) return;
  const dialog = byId('pdf-preview-dialog');
  if (dialog.open) return;
  const frame = byId('pdf-preview-frame');
  const actions = byId('pdf-preview-actions');
  const open = byId('pdf-preview-open');
  const save = byId('pdf-preview-save');
  const choices = [...dialog.querySelectorAll('[data-export-pdf]')];
  const formats = {
    grade:makeVisualSchedulePdf,
    cobertura:makeCoveragePdf,
    individual:makeSchedulePdf
  };
  let url;
  frame.hidden = actions.hidden = true;
  byId('pdf-preview-status').textContent = 'Escolha o formato do PDF.';
  for (const choice of choices) {
    choice.setAttribute('aria-pressed','false');
    choice.onclick = () => {
      const format = choice.dataset.exportPdf;
      let pdf;
      try {
        pdf = formats[format](result);
      } catch {
        byId('pdf-preview-status').textContent = 'Não foi possível gerar este PDF. Tente novamente.';
        return;
      }
      if (url) URL.revokeObjectURL(url);
      const {start,end} = result;
      const filename = exportTabName()+'_'+format+'-'+start+(start===end ? '' : '_a_'+end)+'.pdf';
      url = URL.createObjectURL(new Blob([pdf],{type:'application/pdf'}));
      frame.src = url;
      open.href = url;
      save.href = url;
      save.download = filename;
      frame.hidden = actions.hidden = false;
      for (const button of choices) button.setAttribute('aria-pressed',String(button===choice));
      byId('pdf-preview-status').textContent = 'Prévia · '+choice.textContent;
    };
  }
  byId('pdf-preview-close').onclick = () => dialog.close();
  dialog.onclose = () => {
    frame.removeAttribute('src');
    open.removeAttribute('href');
    save.removeAttribute('href');
    const expired = url;
    if (expired) setTimeout(() => URL.revokeObjectURL(expired),1500);
  };
  dialog.showModal();
}
function escapeDocxText(value) {
  return value.replace(/[&<>]/g,character => ({'&':'&amp;','<':'&lt;','>':'&gt;'})[character])
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');
}
function makeScheduleDocx(schedule) {
  const twips = points => Math.round(points*20);
  const {perPage,rowHeight} = exportPageLayout(schedule.dates.length);
  const font = Math.max(2,Math.floor(Math.min(9,rowHeight*0.68)*2));
  const nameWidth = 108;
  const dateWidth = 100;
  const descriptionWidth = 339;
  const tabs = '<w:tabs><w:tab w:val="left" w:pos="'+twips(nameWidth)+'"/>'+
    '<w:tab w:val="left" w:pos="'+twips(nameWidth+dateWidth)+'"/></w:tabs>';
  const tab = '<w:r><w:tab/></w:r>';
  const measure = document.createElement('canvas').getContext('2d');
  function widthOf(value,size,bold) {
    if (!measure) return Array.from(value).length*size/2;
    measure.font = (bold ? 'bold ' : '')+size/2+'px Arial, sans-serif';
    return measure.measureText(value).width*1.04;
  }
  function run(value,{size=font,bold=false,maxWidth} = {}) {
    const scale = maxWidth
      ? Math.max(1,Math.min(100,Math.floor(maxWidth*100/Math.max(1,widthOf(value,size,bold)))))
      : 100;
    return '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>'+(bold?'<w:b/>':'')+
      '<w:color w:val="172E29"/><w:w w:val="'+scale+'"/><w:sz w:val="'+size+'"/></w:rPr>'+
      '<w:t xml:space="preserve">'+escapeDocxText(value)+'</w:t></w:r>';
  }
  function paragraph(content,line,{pageBreak=false,divider=false} = {}) {
    const border = divider ? '<w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="6B877D"/></w:pBdr>' : '';
    return '<w:p><w:pPr>'+(pageBreak ? '<w:pageBreakBefore/>' : '')+border+tabs+
      '<w:spacing w:before="'+(divider ? 160 : 0)+'" w:after="0" w:line="'+twips(line)+'" w:lineRule="exact"/></w:pPr>'+content+'</w:p>';
  }
  const employees = schedule.people.map((person,personIndex) => {
    const position = personIndex%perPage;
    const names = wrapExportName(person.name,nameWidth-10,line => widthOf(line,font,true));
    const name = index => names[index] ? run(names[index],{bold:true}) : '';
    const notice = tab+run(exportHoursNotice,{size:18});
    const intro = paragraph(name(0)+notice,17,{pageBreak:personIndex>0 && position===0,divider:position>0});
    const heading = paragraph(name(1)+tab+run('Data',{bold:true,size:18})+
      tab+run(exportHoursHeading(),{bold:true,size:18,maxWidth:descriptionWidth-8}),17);
    const days = schedule.dates.map((day,index) => paragraph(name(index+2)+
      tab+run(formatDate(day.iso,true)+' · '+day.label,{maxWidth:dateWidth-8})+
      tab+run(scheduleDayDescription(schedule,person,day,true),{maxWidth:descriptionWidth-8}),rowHeight));
    const footer = paragraph(name(days.length+2)+notice,16);
    const remainingName = names.slice(days.length+3).map((_,index) =>
      paragraph(name(days.length+3+index),rowHeight));
    return intro+heading+days.join('')+footer+remainingName.join('');
  });
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const documentXml = xml+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+
    employees.join('')+'<w:sectPr><w:pgSz w:w="11900" w:h="16840"/><w:pgMar w:top="480" w:right="480" w:bottom="480" w:left="480" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>';
  return zipDocxFiles({
    '[Content_Types].xml':xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml':documentXml
  });
}
function zipDocxFiles(files) {
  const encoder = new TextEncoder();
  const entries = Object.entries(files).map(([name,content]) => ({
    name:encoder.encode(name),data:encoder.encode(content)
  }));
  const localSize = entries.reduce((sum,{name,data}) => sum+30+name.length+data.length,0);
  const centralSize = entries.reduce((sum,{name}) => sum+46+name.length,0);
  const zip = new Uint8Array(localSize+centralSize+22);
  const view = new DataView(zip.buffer);
  const u16 = (offset,value) => view.setUint16(offset,value,true);
  const u32 = (offset,value) => view.setUint32(offset,value,true);
  let local = 0;
  let central = localSize;
  for (const {name,data} of entries) {
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let i=0;i<8;i++) crc = (crc>>>1) ^ (crc&1 ? 0xedb88320 : 0);
    }
    crc ^= 0xffffffff;
    // Store each XML part without compression, using ZIP local and directory headers.
    u32(local,0x04034b50); u16(local+4,20); u16(local+12,33);
    u32(local+14,crc); u32(local+18,data.length); u32(local+22,data.length);
    u16(local+26,name.length);
    zip.set(name,local+30);
    zip.set(data,local+30+name.length);
    u32(central,0x02014b50); u16(central+4,20); u16(central+6,20); u16(central+14,33);
    u32(central+16,crc); u32(central+20,data.length); u32(central+24,data.length);
    u16(central+28,name.length); u32(central+42,local);
    zip.set(name,central+46);
    local += 30+name.length+data.length;
    central += 46+name.length;
  }
  u32(central,0x06054b50); u16(central+8,entries.length); u16(central+10,entries.length);
  u32(central+12,centralSize); u32(central+16,localSize);
  return zip;
}
function downloadDocx() {
  if (!result) return;
  const {start,end} = result;
  const url = URL.createObjectURL(new Blob([makeScheduleDocx(result)],{
    type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'escala-individual-'+start+(start===end ? '' : '_a_'+end)+'.docx';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1500);
}
function csvDayMark(value) {
  const mark = value.trim().match(/^(F\(Feriado\)|FC|FA|FP|FO|FE|AT|FH|SE|F|T)(?=\s|$)/)?.[1];
  return mark === 'F(Feriado)' ? 'FH' : mark;
}
function csvEmployeeName(value) {
  return value?.replace(/^'(\s*[=+@-])/,'$1').trim() ?? '';
}
function csvRetentionStart(end) {
  // The day after the last exported date is the exclusive end of the window.
  const boundary = new Date(Date.parse(end+'T00:00:00Z')+DAY);
  const day = boundary.getUTCDate();
  boundary.setUTCDate(1);
  boundary.setUTCFullYear(boundary.getUTCFullYear()-1);
  const monthEnd = new Date(boundary);
  monthEnd.setUTCMonth(monthEnd.getUTCMonth()+1,0);
  boundary.setUTCDate(Math.min(day,monthEnd.getUTCDate()));
  return isoDate(boundary);
}
function mergeScheduleCsv(archive,current) {
  const previousHeader = archive?.[0] ?? [];
  const currentHeader = current[0];
  const datesIn = header => header.flatMap((label,index) => csvDate(label) ? [{label,index}] : []);
  const currentDays = datesIn(currentHeader);
  const firstDay = currentDays[0].index;
  const afterDays = currentDays.at(-1).index+1;
  const merged = new Map(datesIn(previousHeader).map(day => [csvDate(day.label),{...day,old:true}]));
  for (const day of currentDays) merged.set(csvDate(day.label),day);
  const ordered = [...merged].sort(([a],[b]) => a.localeCompare(b));
  const cutoff = csvRetentionStart(ordered.at(-1)[0]);
  const retained = ordered.filter(([iso]) => iso>=cutoff).map(([,day]) => day);
  if (!archive && retained.length===currentDays.length) return current;
  const mergedDays = retained.map(day => day.label);
  const header = [...currentHeader.slice(0,firstDay),...mergedDays,...currentHeader.slice(afterDays)];
  const previous = (archive ?? []).slice(1).map(row => ({
    row,name:csvEmployeeName(row[0]),role:row[1],shift:currentShiftLabel(row[previousHeader.indexOf('Turno')])
  }));
  const next = current.slice(1).map(row => ({row,name:csvEmployeeName(row[0]),role:row[1],shift:row[2]}));
  const matches = new Map();
  const available = new Set(previous);
  for (const employee of next) {
    const match = [...available].find(other => employee.name===other.name && employee.role===other.role && employee.shift===other.shift);
    if (match) { matches.set(employee,match); available.delete(match); }
  }
  for (const employee of next) {
    if (matches.has(employee)) continue;
    const same = [...available].filter(other => employee.name===other.name && employee.role===other.role);
    const unmatched = next.filter(other => !matches.has(other) && other.name===employee.name && other.role===employee.role);
    if (same.length===1 && unmatched.length===1) { matches.set(employee,same[0]); available.delete(same[0]); }
  }
  for (const employee of next) {
    if (matches.has(employee)) continue;
    const same = [...available].filter(other => employee.name===other.name);
    const unmatched = next.filter(other => !matches.has(other) && other.name===employee.name);
    if (same.length===1 && unmatched.length===1) { matches.set(employee,same[0]); available.delete(same[0]); }
  }
  function mergedRow(prior,latest) {
    const metadata = label => {
      if (latest) return latest.row[currentHeader.indexOf(label)] ?? '';
      if (label === 'Colaborador') return prior.name;
      const value = prior.row[previousHeader.indexOf(label)] ?? '';
      return label==='Turno' ? currentShiftLabel(value) : value;
    };
    const values = retained.map(({index,old}) => old
      ? (prior?.row[index] ?? '').replace(/^(T · )horário quebrado(?= · |$)/i,'$1'+shifts[2])
      : latest?.row[index] ?? '');
    let work=0,off=0,saturday=0,sunday=0,vacation=0,medical=0,holiday=0;
    values.forEach((value,i) => {
      const mark = csvDayMark(value);
      if (!mark || mark === 'SE') return;
      if (mark === 'T') { work++; return; }
      if (mark === 'FE') { vacation++; return; }
      if (mark === 'AT') { medical++; return; }
      if (mark === 'FH') { holiday++; return; }
      off++;
      const weekday = cycleDay(Date.parse(csvDate(mergedDays[i])))%7;
      if (weekday===5) saturday++;
      if (weekday===6) sunday++;
    });
    return [
      ...currentHeader.slice(0,firstDay).map(metadata),...values,
      ...currentHeader.slice(afterDays).map(label => ({
        'Trabalho':work,'Folgas':off,'Sábados de folga':saturday,'Domingos de folga':sunday,
        'Dias de férias':vacation,'Dias de atestado':medical,'Feriados de folga':holiday
      })[label] ?? metadata(label))
    ];
  }
  return [header,...next.map(employee => mergedRow(matches.get(employee),employee)),...[...available].filter(({row}) => retained.some(({index,old}) => old && row[index]?.trim())).map(prior => mergedRow(prior))];
}
function download() {
  const {start,end,people,dates,holidays:marked} = result;
  const lines = [['Colaborador','Função','Turno','Horário do turno',...dates.map(d=>[formatDate(d.iso)+' '+d.label,marked.has(d.iso) ? 'Feriado' : '',businessHoursLabel(d.date)].filter(Boolean).join(' · ')),'Trabalho','Folgas','Sábados de folga','Domingos de folga','Dias de férias','Dias de atestado','Feriados de folga','Até 2 domingos seguidos','Modo de folgas','Função que cobre','Início das férias','Fim das férias','Folga sábados e domingos','Folga feriados','Até 3 domingos seguidos','Não folga nos dias','Folgas pendentes','Folgas fixas nos dias','Turno excepcional no sábado','Turno excepcional no domingo','Turno excepcional no feriado']];
  shifts.flatMap(shift => people.filter(person => person.shift === shift)).forEach(person=>{
    const labels = dates.map(d => {
      if (onMedicalLeave(person,d.iso)) return 'AT — Atestado';
      if (onVacation(person,d.iso)) return 'FE — Férias';
      if (person.role===outsourcedDeliveryRole && offOn(person,d.date)) return 'SE — Sem expediente';
      if (additionalHolidayOff(person,d.iso,d.date)) return 'F(Feriado) — Feriado sem expediente';
      const assigned = dailyAssignment(person,d.date);
      const coverage = coverageFor(result,person,d.date);
      const effectiveShift = assigned ?? person.shift;
      const roleWorked = coverage?.role ?? person.role;
      const timing = offOn(person,d.date) ? null : shiftDayTiming(effectiveShift,d.date,roleWorked,result,person);
      if (timing) return [
        'T', classifiedShift(effectiveShift,d.date,roleWorked,result,person,timing), roleWorked!==pharmacistRole && person.shiftOverrides?.[d.iso]===effectiveShift ? 'Turno definido' : '',shiftHoursLabel(effectiveShift,d.date,roleWorked,result,person) || 'Horário não cadastrado',
        shiftAdjustmentNote(timing),effectiveShift===exceptionalShift && classifiedShift(effectiveShift,d.date,roleWorked,result,person,timing)===shifts[0] ? 'Origem: Turno excepcional' : '',coverage ? coverage.manual ? 'Apoio em '+coverage.role : 'Cobre '+coverage.role+' — '+coverage.name : '',coverageSupportLabel(result,person,d.date)
      ].filter(Boolean).join(' · ');
      const holiday = person.compensations.get(d.date);
      if (pendingRestOn(person,d.iso)) return 'FP — folga pendente';
      return holiday ? 'FC — feriado '+formatDate(holiday) : person.markedOff.has(d.iso) ? 'FA — folga agendada' : offOn(person,d.date) ? 'F' : 'T';
    });
    const off = countDaysOff(person,dates);
    lines.push([person.name,person.role,person.shift,shiftHoursLabel(person.shift,undefined,person.role),...labels,dates.length-off.total-off.vacation-off.medical-off.holiday-off.noDuty,off.total,off.saturday,off.sunday,off.vacation,off.medical,off.holiday,person.flexSunday ? 'Sim' : 'Não',result.mode,person.reliefRole ?? '',person.vacationStart ?? '',person.vacationEnd ?? '',person.weekendsOff ? 'Sim' : '',person.holidaysOff ? 'Sim' : '',person.flexThirdSunday ? 'Sim' : '',(person.personalNoOffDays ?? []).map(day => weekdayNames[day]).join(', '),(person.pendingRest ?? []).join(', '),(person.fixedOffDays ?? []).map(day => weekdayNames[day]).join(', '),person.exceptionalSaturday ? 'Sim' : '',person.exceptionalSunday ? 'Sim' : '',person.exceptionalHoliday ? 'Sim' : '']);
  });
  const quote = value => '"'+String(value).replace(/^[\s]*[=+@-]/, match=>"'"+match).replaceAll('"','""')+'"';
  if (importedRange && !importedRange.archive) {
    byId('status').textContent = 'Importe novamente o CSV anterior para incluir todos os seus dias no arquivo unificado.';
    return;
  }
  const combined = mergeScheduleCsv(importedRange?.archive,lines);
  const csv = combined.map(line=>line.map(quote).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  const fileDates = combined[0].map(csvDate).filter(Boolean);
  const fileStart = fileDates[0] ?? start;
  const fileEnd = fileDates.at(-1) ?? end;
  link.download = exportTabName()+'_escala-5x2-'+fileStart+(fileStart===fileEnd ? '' : '_a_'+fileEnd)+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  const csv = text.replace(/^\uFEFF/,'');
  for (let i=0;i<csv.length;i++) {
    const char = csv[i];
    if (char === '"') {
      if (quoted && csv[i+1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (char === ';' || char === '\n' || char === '\r')) {
      row.push(field);
      field = '';
      if (char !== ';') {
        if (char === '\r' && csv[i+1] === '\n') i++;
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else field += char;
  }
  if (quoted) throw Error('O arquivo CSV está incompleto.');
  row.push(field);
  if (row.some(Boolean)) rows.push(row);
  return rows;
}
function csvDate(value) {
  const match = value?.match(/^(\d{2})\/(\d{2})\/(\d{4})(?=\s|$)/);
  if (!match) return undefined;
  const iso = match[3]+'-'+match[2]+'-'+match[1];
  const date = Date.parse(iso+'T00:00:00Z');
  return Number.isFinite(date) && isoDate(date) === iso ? iso : undefined;
}
function readPreviousSchedule(text) {
  const archive = parseCsv(text);
  const [header,...rows] = archive;
  if (header?.[0] !== 'Colaborador' || header[1] !== 'Função' || !rows.length) {
    throw Error('Selecione um CSV exportado pelo app Escala 5×2.');
  }
  const columns = header.flatMap((name,index) => {
    const iso = csvDate(name);
    return iso ? [{iso,index,holiday:name.includes('· Feriado'),closed:name.includes('· Feriado') && name.includes('· Fechado')}] : [];
  });
  if (!columns.length || columns.some(({iso},i) => i && Date.parse(iso)-Date.parse(columns[i-1].iso)!==DAY)) {
    throw Error('O CSV precisa ter uma sequência contínua de datas com dia, mês e ano.');
  }
  const shiftColumn = header.indexOf('Turno');
  const flexColumn = header.indexOf('Até 2 domingos seguidos');
  const thirdFlexColumn = header.indexOf('Até 3 domingos seguidos');
  const modeColumn = header.indexOf('Modo de folgas');
  const reliefColumn = header.indexOf('Função que cobre');
  const vacationStartColumn = header.indexOf('Início das férias');
  const vacationEndColumn = header.indexOf('Fim das férias');
  const weekendsOffColumn = header.indexOf('Folga sábados e domingos');
  const holidaysOffColumn = header.indexOf('Folga feriados');
  const personalDaysColumn = header.indexOf('Não folga nos dias');
  const pendingRestColumn = header.indexOf('Folgas pendentes');
  const fixedOffDaysColumn = header.indexOf('Folgas fixas nos dias');
  const exceptionalSaturdayColumn=header.indexOf('Turno excepcional no sábado');
  const exceptionalSundayColumn=header.indexOf('Turno excepcional no domingo');
  const exceptionalHolidayColumn=header.indexOf('Turno excepcional no feriado');
  const historyColumns = columns;
  const currentRows = rows.filter(row => row[columns.at(-1).index]?.trim());
  if (!currentRows.length) throw Error('O CSV não tem funcionários na última data da escala.');
  const people = currentRows.map(row => {
    const name = csvEmployeeName(row[0]);
    const savedRole = row[1];
    if (!name || (!isTeamRole(savedRole) && savedRole !== 'Outro')) throw Error('Há um funcionário sem nome ou com função inválida no CSV.');
    const role = savedRole === 'Outro' ? '' : savedRole;
    const history = Object.fromEntries(historyColumns.flatMap(({iso,index}) => {
      const value = row[index]?.trim() ?? '';
      if (!value) return [];
      const mark = csvDayMark(value);
      if (!mark) throw Error('Marcação inválida para '+name+' em '+formatDate(iso)+'.');
      const origin = mark === 'FC' ? csvDate(value.match(/\d{2}\/\d{2}\/\d{4}/)?.[0]) : undefined;
      return [[iso,origin ? 'FC:'+origin : mark === 'FO' ? 'FA' : mark]];
    }));
    const historyShifts = Object.fromEntries(columns.flatMap(({iso,index}) => {
      const entries = row[index]?.split(' · ') ?? [];
      const shift = currentShiftLabel(entries.includes('Origem: Turno excepcional') ? exceptionalShift : entries[1]);
      return history[iso]==='T' && shifts.slice(0,3).includes(shift) ? [[iso,shift]] : [];
    }));
    const sundays = Object.entries(history).filter(([iso]) => cycleDay(Date.parse(iso))%7===6);
    const observedFlex = sundays.some(([,mark],i) => i>0 && mark==='T' && sundays[i-1][1]==='T');
    const savedShift = currentShiftLabel(row[shiftColumn]);
    const blockedDays = row[personalDaysColumn]?.split(',').map(name => weekdayNames.indexOf(name.trim())).filter(day => day>=0 && day<6);
    return {name,role,exceptionalSaturday:exceptionalSaturdayColumn<0 ? undefined : row[exceptionalSaturdayColumn]==='Sim',exceptionalSunday:exceptionalSundayColumn<0 ? undefined : row[exceptionalSundayColumn]==='Sim',exceptionalHoliday:exceptionalHolidayColumn<0 ? undefined : row[exceptionalHolidayColumn]==='Sim',pendingRest:row[pendingRestColumn]?.split(', ').filter(Boolean) ?? Object.keys(history).filter(iso => history[iso]==='FP'),personalNoOffDays:blockedDays?.length ? blockedDays : undefined,fixedOffDays:fixedOffDaysColumn<0 ? undefined : (row[fixedOffDaysColumn] ?? '').split(',').map(name => weekdayNames.indexOf(name.trim())).filter(day => day>=0),weekendsOff:weekendsOffColumn<0 ? undefined : row[weekendsOffColumn]==='Sim',
      holidaysOff:holidaysOffColumn<0 ? undefined : row[holidaysOffColumn]==='Sim',shift:shifts.includes(savedShift) ? savedShift : shifts[3],
      history,historyShifts,vacationStart:row[vacationStartColumn],vacationEnd:row[vacationEndColumn],reliefRole:reliefColumn<0 ? undefined : reliefTargets(row[reliefColumn]).length ? row[reliefColumn] : '',flexThirdSunday:thirdFlexColumn<0 ? undefined : row[thirdFlexColumn]==='Sim',flexSunday:flexColumn>=0 ? row[flexColumn]==='Sim' : observedFlex ? true : undefined};
  });
  const start = columns[0].iso;
  const end = columns.at(-1).iso;
  return {people,start,end,archive,mode:currentRows[0][modeColumn],holidays:historyColumns.filter(day => day.holiday).map(day => day.iso),closedHolidays:historyColumns.filter(day => day.closed).map(day => day.iso)};
}
function updateImportStatus() {
  byId('clear-import').hidden = !importedRange;
  byId('import-status').textContent = importedRange
    ? 'Escala anterior carregada: '+formatDate(importedRange.start)+' a '+formatDate(importedRange.end)+'.'+
      (importedRange.archive ? '' : ' Reimporte o mesmo CSV para baixar o arquivo unificado.')
    : 'Importe a equipe e ajuste o período para revisar ou continuar a escala do CSV.';
}
async function importSchedule(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const previous = readPreviousSchedule(await file.text());
    const next = new Date(Date.parse(previous.end+'T00:00:00Z')+DAY);
    const last = new Date(next);
    last.setUTCMonth(last.getUTCMonth()+1,0);
    if (isoDate(next)>byId('start').max) throw Error('A nova escala ultrapassa o limite de datas do app.');
    const current = readTeam(byId('start').value,byId('end').value);
    if (importedRange && !importedRange.archive && importedRange.start===previous.start && importedRange.end===previous.end) {
      importedRange.archive = previous.archive;
      const currentRows = teamRows();
      current.forEach((person,index) => {
        const saved = previous.people.find(item => item.name===person.name && item.role===person.role && item.shift===person.shift);
        if (!saved) return;
        historyByRow.set(currentRows[index],saved.history);
        historyShiftsByRow.set(currentRows[index],saved.historyShifts);
      });
      markSchedulePending();
      updateImportStatus();
      saveTabDraft();
      return;
    }
    byId('people').replaceChildren();
    importedRange = {start:previous.start,end:previous.end,archive:previous.archive};
    previous.holidays.forEach(date => holidays.add(date));
    previous.closedHolidays.forEach(date => closedHolidayDays.add(date));
    byId('start').value = isoDate(next);
    byId('end').value = isoDate(last);
    if (['rotate','sunday-off'].includes(previous.mode)) byId('mode').value = previous.mode;
    for (const person of previous.people) {
      let index = current.findIndex(item => item.name===person.name && item.role===person.role && item.shift===person.shift);
      if (index<0) index = current.findIndex(item => item.name===person.name && item.role===person.role);
      const saved = index<0 ? undefined : current.splice(index,1)[0];
      addPerson({...saved,...person,exceptionalSaturday:person.exceptionalSaturday ?? saved?.exceptionalSaturday,exceptionalSunday:person.exceptionalSunday ?? saved?.exceptionalSunday,exceptionalHoliday:person.exceptionalHoliday ?? saved?.exceptionalHoliday,fixedOffDays:person.fixedOffDays ?? saved?.fixedOffDays,weekendsOff:person.weekendsOff ?? saved?.weekendsOff,holidaysOff:person.holidaysOff ?? saved?.holidaysOff,vacationStart:person.vacationStart ?? saved?.vacationStart,vacationEnd:person.vacationEnd ?? saved?.vacationEnd,reliefRole:person.reliefRole ?? saved?.reliefRole,flexThirdSunday:person.flexThirdSunday ?? saved?.flexThirdSunday ?? false,flexSunday:person.flexSunday ?? saved?.flexSunday ?? false});
    }
    updateHolidayList();
    updateRule();
    updateImportStatus();
    markSchedulePending();
    saveSettings({start:byId('start').value,end:byId('end').value,mode:byId('mode').value,people:readTeam(byId('start').value,byId('end').value)});
  } catch (error) {
    byId('import-status').textContent = error.message;
  } finally {
    event.target.value = '';
  }
}
function scrollScaleWithWheel(grid,event) {
  if (event.ctrlKey || event.shiftKey || !event.deltaY || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
  const limit = grid.scrollWidth-grid.clientWidth;
  const current = grid.scrollLeft;
  if (limit <= 0 || (event.deltaY < 0 && current <= 0) || (event.deltaY > 0 && current >= limit-0.5)) return;
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? grid.clientWidth : 1;
  grid.scrollLeft = Math.max(0,Math.min(limit,current+event.deltaY*unit));
  event.preventDefault();
}
if (typeof document==='undefined') {
  self.onmessage = ({data}) => {
    businessHours = data.businessHours;
    shiftHours = data.shiftHours;
    blockedOffDays = data.blockedOffDays;
    importedRange = data.importedRange;
    for (const date of data.holidays) holidays.add(date);
    for (const date of data.closedHolidayDays) closedHolidayDays.add(date);
    Object.assign(clerkRecommendations,data.clerkRecommendations);
    try {
      computeSchedule(data.schedule);
      self.postMessage({schedule:result,continuousDates:[...continuousClerkDates]});
    } catch (error) {
      self.postMessage({error:error.message,cashCoverage:error instanceof CashCoverageError});
    }
  };
} else {
  const scaleGrid = byId('grid');
  scaleGrid.addEventListener('wheel',event => scrollScaleWithWheel(scaleGrid,event),{passive:false});
  const savedMonth = stored?.month ?? '2027-01';
  const finalDay = new Date(savedMonth+'-01T00:00:00Z');
  finalDay.setUTCMonth(finalDay.getUTCMonth()+1,0);
  byId('start').value = stored?.start ?? savedMonth+'-01';
  byId('end').value = stored?.end ?? finalDay.toISOString().slice(0,10);
  const savedPeople = stored?.people ?? defaults;
  const initialPeople = !stored?.people && !importedRange && defaultParameters?.team?.length
    ? restoreDefaultTeam(defaultParameters.team,savedPeople)
    : savedPeople;
  initialPeople.forEach(person => addPerson(person));
  const initialMode = stored?.mode ?? defaultParameters?.mode;
  byId('mode').value = initialMode === 'sunday-off' ? 'sunday-off' : 'rotate';
  const peopleList = byId('people');
  peopleList.ondragover = event => {
    if (!draggedRow) return;
    const group = event.target.closest('.team-group');
    if (!group?.contains(draggedRow)) {
      clearInsertion();
      return;
    }
    const next = insertionAt(draggedRow.parentElement.children,draggedRow,event.clientY);
    if (!next) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (insertion?.target === next.target && insertion.after === next.after) return;
    clearInsertion();
    insertion = next;
    next.target.classList.add(next.after ? 'insert-after' : 'insert-before');
  };
  peopleList.ondragleave = event => {
    if (!peopleList.contains(event.relatedTarget)) clearInsertion();
  };
  peopleList.ondrop = event => {
    if (!draggedRow) return;
    event.preventDefault();
    const group = event.target.closest('.team-group');
    if (!group?.contains(draggedRow)) {
      clearInsertion();
      return;
    }
    const next = insertionAt(draggedRow.parentElement.children,draggedRow,event.clientY);
    clearInsertion();
    if (next) movePerson(draggedRow,next.target,next.after);
  };
  byId('import-csv').onchange = importSchedule;
  byId('clear-import').onclick = () => {
    importedRange = null;
    for (const row of teamRows()) {
      historyByRow.set(row,{});
      historyShiftsByRow.set(row,{});
    }
    updateImportStatus();
    markSchedulePending();
    saveSettings({start:byId('start').value,end:byId('end').value,mode:byId('mode').value,people:readTeam(byId('start').value,byId('end').value)});
  };
  updateImportStatus();
  byId('mode').onchange = updateRule;
  byId('add').onclick = () => {
    addPerson(undefined,true).focus();
    markSchedulePending();
  };
  byId('start').onchange = byId('end').onchange = () => {
    updateHolidayList();
    for (const row of teamRows()) {
      absencesByRow.get(row).refresh();
      pendingRestByRow.get(row).refresh();
      medicalDatesByRow.get(row).refresh();
      overridesByRow.get(row).refresh();
    }
  };
  byId('add-holiday').onclick = addHoliday;
  byId('holiday').onkeydown = event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addHoliday();
    }
  };
  setupScheduleCity();
  updateHolidayList();
  const setup = byId('setup');
  setup.onsubmit = event => event.preventDefault();
  setup.addEventListener('change',event => {
    if (event.target.matches('[data-field], #start, #end, #mode, #allow-two-cash, #no-off-days input, #people .sunday-option input')) {
      markSchedulePending();
    }
  });
  setup.addEventListener('input',event => {
    if (event.target.matches('[data-field="name"]')) markSchedulePending();
  });
  byId('generate-schedule').onclick = () => {
    if (setup.reportValidity()) generate();
  };
  byId('csv').onclick = download;
  byId('pdf').onclick = previewPdf;
  byId('docx').onclick = downloadDocx;
  setupShiftHours();
  setupBusinessHours();
  setupClerkRecommendations();
  setupBlockedOffDays();
  byId('allow-two-cash').checked = stored?.allowTwoCash === true;
  byId('cash-coverage-option').hidden = !byId('allow-two-cash').checked;
  setupScheduleTabs();
  byId('save-default-parameters').onclick = saveDefaultParameters;
  byId('back-to-top').onclick = backToTop;
  updateRule();
  restoreGeneratedSchedule();
}
