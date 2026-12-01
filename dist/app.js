'use strict';
const $ = id => document.getElementById(id);
const paths = {
  logo:'<path d="M5 17v-6m7 6V6m7 11V9" stroke-width="3"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list:'<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  left:'<path d="m15 6-6 6 6 6"/>', right:'<path d="m9 6 6 6-6 6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  wallet:'<path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14v9H6a3 3 0 0 1-3-3V7m17 6h-5v3h5"/>',
  downleft:'<path d="m17 7-10 10m0-8v8h8"/>', upright:'<path d="M7 17 17 7m-8 0h8v8"/>',
  bag:'<path d="M4 8h16l1 13H3L4 8Zm4 1V7a4 4 0 0 1 8 0v2"/>',
  home:'<path d="m3 11 9-8 9 8M5 10v10h14V10m-9 10v-6h4v6"/>',
  car:'<path d="m4 10 2-5h12l2 5M4 10h16l1 2v6H3v-6l1-2Zm2 8v2m12-2v2M7 14h.01M17 14h.01"/>',
  cup:'<path d="M4 7h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V7Zm13 1h2a2 2 0 0 1 0 4h-2M3 21h16"/>'
};
const icon = key => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[key] + '</svg>';
document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
const categories = {
  expense:['Groceries','Housing','Transport','Food & drink','Shopping','Bills','Entertainment','Other'],
  income:['Salary','Freelance','Gift','Other']
};
const categoriesFor = (type, data = state) => [...categories[type],...(data.customCategories?.[type] ?? [])];
const categoryKey = name => name.toLowerCase();
const categoryIcons = new Map([['Housing','home'],['Transport','car'],['Food & drink','cup'],['Groceries','bag']]);
const money = new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'});
const cash = cents => money.format(cents / 100);
const localDate = new Date();
const today = [localDate.getFullYear(),localDate.getMonth()+1,localDate.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
let month = today.slice(0,7);
let range = null;
let accountFilter = '';
const mainAccount = 'main';
const accountKinds = {account:'Bank or wallet',cash:'Cash',person:'Person holding money'};
const defaultAccounts = [{id:mainAccount,name:'Main account',kind:'account'}];
const accountsFor = (data = state) => data.accounts ?? defaultAccounts;
const accountOf = entry => entry.account ?? mainAccount;
const newId = () => globalThis.crypto?.randomUUID?.() || Date.now()+'-'+Math.random();
const demoRows = [
  [2,'Monthly salary','Salary',48000,'income'], [2,'Apartment rent','Housing',11000],
  [4,'Electricity bill','Bills',1650], [7,'Weekly groceries','Groceries',2460],
  [8,'Train and rides','Transport',680], [9,'Lunch with friends','Food & drink',850],
  [15,'Pantry restock','Groceries',1420], [22,'Internet bill','Bills',1499]
];
const initial = () => ({
  entries:demoRows.map(([day,description,category,value,type='expense'],i)=>({
    id:'demo-'+i, date:month+'-'+String(day).padStart(2,'0'), description, category, cents:value*100, type, demo:true
  })),
  budgets:{[month]:2800000}, demoBudget:month
});
const key = 'ledger-budget-v1';
let state;
let noticeTimer;
function notify(message) {
  $('notice').textContent = message;
  $('notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(()=>{ $('notice').hidden = true; },4500);
}
try { state = JSON.parse(localStorage.getItem(key)) || initial(); }
catch { state = initial(); notify('Browser storage could not be read.'); }
function commit(value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { notify('Could not save. Check your browser storage settings.'); return false; }
  state = value;
  return true;
}
const backupFormat = 'ledger-backup';
const maxBackupBytes = 20 * 1024 * 1024;
const maxCents = 99999999900;
const validMonth = value => typeof value === 'string' && /^(19[0-9]{2}|[2-9][0-9]{3})-(0[1-9]|1[0-2])$/.test(value);
const validCents = value => Number.isSafeInteger(value) && value > 0 && value <= maxCents;
const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  validMonth(date.slice(0,7)) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
function readBackup(json) {
  const backup = JSON.parse(json);
  const invalid = () => { throw new Error('Invalid Ledger backup'); };
  if (backup?.format !== backupFormat || backup.version !== 1) invalid();
  const {entries,budgets,demoBudget,customCategories = {},categoryLimits = {},accounts = defaultAccounts} = backup.data ?? {};
  if (!Array.isArray(entries) || !budgets || typeof budgets !== 'object' || Array.isArray(budgets)) invalid();
  if (!Array.isArray(accounts)) invalid();
  const accountIds = new Set();
  const accountNames = new Set();
  const checkedAccounts = accounts.map(account=>{
    const {id,name,kind} = account ?? {};
    if (typeof id !== 'string' || !id || accountIds.has(id) ||
        typeof name !== 'string' || !name || name.trim() !== name || name.length > 40 ||
        accountNames.has(categoryKey(name)) || typeof kind !== 'string' || !Object.hasOwn(accountKinds,kind)) invalid();
    accountIds.add(id);
    accountNames.add(categoryKey(name));
    return {id,name,kind};
  });
  if (!accountIds.has(mainAccount)) invalid();
  const checkedBudgets = {};
  for (const [month,value] of Object.entries(budgets)) {
    if (!validMonth(month) || !validCents(value)) invalid();
    checkedBudgets[month] = value;
  }
  if (demoBudget != null && (!validMonth(demoBudget) || !Object.hasOwn(checkedBudgets,demoBudget))) invalid();
  if (!customCategories || typeof customCategories !== 'object' || Array.isArray(customCategories)) invalid();
  const checkedCustom = {};
  for (const type of ['expense','income']) {
    const names = customCategories?.[type] ?? [];
    if (!Array.isArray(names)) invalid();
    const used = new Set(categories[type].map(categoryKey));
    checkedCustom[type] = names.map(name=>{
      if (typeof name !== 'string' || !name || name.trim() !== name || name.length > 32 || used.has(categoryKey(name))) invalid();
      used.add(categoryKey(name));
      return name;
    });
  }
  if (!categoryLimits || typeof categoryLimits !== 'object' || Array.isArray(categoryLimits)) invalid();
  const expenseCategories = categoriesFor('expense',{customCategories:checkedCustom});
  const checkedLimits = Object.fromEntries(Object.entries(categoryLimits).map(([period,limits])=>{
    if (!validMonth(period) || !limits || typeof limits !== 'object' || Array.isArray(limits)) invalid();
    const pairs = Object.entries(limits);
    for (const [category,value] of pairs) {
      if (!expenseCategories.includes(category) || !validCents(value)) invalid();
    }
    return [period,Object.fromEntries(pairs)];
  }));
  const ids = new Set();
  const checkedEntries = entries.map(entry => {
    const {id,description,date,type,category,cents,demo,account = mainAccount,destination} = entry ?? {};
    if (typeof id !== 'string' || !id || ids.has(id) ||
        typeof description !== 'string' || !description.trim() || description.length > 80 ||
        !validDate(date) || !['expense','income','opening','transfer'].includes(type) ||
        !accountIds.has(account) || !validCents(cents) ||
        (type === 'transfer' && (!accountIds.has(destination) || account === destination)) ||
        ((type === 'expense' || type === 'income') && !categoriesFor(type,{customCategories:checkedCustom}).includes(category)) ||
        (demo !== undefined && typeof demo !== 'boolean')) invalid();
    ids.add(id);
    return {id,description,date,type,cents,account,
      ...(type === 'transfer' ? {destination} : type === 'opening' ? {} : {category}),
      ...(demo ? {demo:true} : {})};
  });
  return {entries:checkedEntries,budgets:checkedBudgets,demoBudget:demoBudget ?? null,customCategories:checkedCustom,categoryLimits:checkedLimits,accounts:checkedAccounts};
}
$('export-backup').onclick = async () => {
  const json = JSON.stringify({format:backupFormat,version:1,data:state},null,2);
  const filename = 'ledger-backup-'+today+'.json';
  const blob = new Blob([json],{type:'application/json'});
  if (blob.size > maxBackupBytes) {
    notify('This backup exceeds the 20 MB file limit.');
    return;
  }
  const button = $('export-backup');
  button.disabled = true;
  try {
    const nativeBackup = globalThis.Capacitor?.Plugins?.LedgerBackup;
    if (nativeBackup) {
      const result = await nativeBackup.save({filename,json});
      if (result.saved) notify('Backup saved.');
    } else {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      notify('Backup download started.');
    }
  } catch {
    notify('Could not save the backup. Try a different location.');
  } finally {
    button.disabled = false;
  }
};
$('restore-backup').onclick = ()=>$('backup-file').click();
$('backup-file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > maxBackupBytes) {
    notify('Choose a Ledger backup under 20 MB.');
    return;
  }
  let restored;
  try {
    restored = readBackup(await file.text());
  } catch {
    notify('Could not read a valid Ledger backup. Your records are still here.');
    return;
  }
  const count = restored.entries.length;
  const budgetCount = Object.keys(restored.budgets).length;
  if (!confirm('Restore '+count+' transaction(s) and '+budgetCount+' monthly budget(s)? This replaces the records on this device.')) return;
  if (commit(restored)) {
    clearUndo();
    accountFilter = '';
    range = null;
    $('period-mode').value = 'month';
    resetAccountForm();
    const months = [...restored.entries.map(entry=>entry.date.slice(0,7)),...Object.keys(restored.budgets),...Object.keys(restored.categoryLimits)];
    if (!months.includes(month) && months.length) month = months.sort().at(-1);
    render();
    notify('Backup restored.');
  }
};
function summarize(entries) {
  let income = 0, expense = 0;
  for (const entry of entries) {
    if (entry.type === 'income') income += entry.cents;
    if (entry.type === 'expense') expense += entry.cents;
  }
  return {income,expense};
}
function balanceChange(entry, account) {
  if (entry.type === 'transfer') {
    if (!account) return 0;
    if (entry.destination === account) return entry.cents;
    return accountOf(entry) === account ? -entry.cents : 0;
  }
  if (account && accountOf(entry) !== account) return 0;
  return entry.type === 'expense' ? -entry.cents : entry.cents;
}
function accountMatches(entry, account) {
  return !account || accountOf(entry) === account || (entry.type === 'transfer' && entry.destination === account);
}
function monthDates(period) {
  const [year,number] = period.split('-').map(Number);
  const last = new Date(Date.UTC(year,number,0)).getUTCDate();
  return {start:period+'-01',end:period+'-'+last};
}
function renderCategoryBudgets(entries) {
  const select = $('limit-category');
  const selected = select.value;
  select.replaceChildren(...categoriesFor('expense').map(category=>new Option(category,category,false,category===selected)));
  const limits = state.categoryLimits?.[month] ?? {};
  if (document.activeElement !== $('category-limit')) {
    $('category-limit').value = Object.hasOwn(limits,select.value) ? (limits[select.value]/100).toFixed(2) : '';
  }
  const spending = new Map();
  for (const entry of entries) {
    if (entry.type === 'expense') spending.set(entry.category,(spending.get(entry.category) ?? 0)+entry.cents);
  }
  const container = $('category-budgets');
  container.replaceChildren();
  for (const [category,limit] of Object.entries(limits)) {
    const row = document.createElement('div');
    row.className = 'category-budget';
    const content = document.createElement('div');
    const label = document.createElement('strong');
    label.textContent = category;
    const detail = document.createElement('p');
    const spent = spending.get(category) ?? 0;
    const remaining = limit-spent;
    detail.textContent = cash(spent)+' of '+cash(limit)+' · '+cash(Math.abs(remaining))+(remaining<0?' over':' left');
    content.append(label,detail);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'secondary';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label','Remove '+category+' limit');
    remove.onclick = ()=>{
      const updated = {...limits};
      delete updated[category];
      if (commit({...state,categoryLimits:{...state.categoryLimits,[month]:updated}})) {
        render();
        select.focus();
        notify('Category limit removed.');
      }
    };
    row.append(content,remove);
    container.append(row);
  }
  $('custom-categories').textContent = ['expense','income'].flatMap(type=>(state.customCategories?.[type] ?? []).map(name=>name+' ('+type+')')).join(' · ');
}
function budgetMarkup(spent, limit) {
  if (!limit) return '<strong class="budget-number">'+cash(spent)+'</strong><p>Spent this month. No budget set yet.</p>';
  const remaining = limit-spent;
  return '<strong class="budget-number">'+cash(spent)+' <small>of '+cash(limit)+'</small></strong>'+
    '<progress aria-label="Monthly budget used" class="'+(remaining<0?'over':'')+'" max="'+limit+'" value="'+Math.min(spent,limit)+'"></progress>'+
    '<p class="budget-copy">'+cash(Math.abs(remaining))+(remaining<0?' over budget':' left to spend')+'</p>';
}
function drawChart(entries, period, customRange) {
  const day = 86400000;
  const start = Date.parse(period.start);
  const days = (Date.parse(period.end)-start)/day+1;
  const width = customRange ? Math.ceil(days/5) : 7;
  const bars = Array.from({length:Math.ceil(days/width)},()=>0);
  for (const entry of entries) {
    if (entry.type === 'expense') bars[Math.floor((Date.parse(entry.date)-start)/day/width)] += entry.cents;
  }
  $('chart-caption').textContent = customRange ? 'Expenses across the selected dates' : 'Expenses by week of the month';
  if (!bars.some(Boolean)) {
    $('chart').innerHTML = '<p class="empty">No spending in this period.</p>';
    return;
  }
  const labels = bars.map((_,i)=>shortDate.format(new Date(start+i*width*day)));
  const peak = Math.max(...bars);
  const step = 10 ** Math.floor(Math.log10(Math.max(peak/200,1))) * 100;
  const ceiling = peak ? Math.ceil(peak/(step*2))*step*2 : 100000;
  const compact = new Intl.NumberFormat('en-PH',{notation:'compact',maximumFractionDigits:1});
  $('chart').innerHTML = '<div class="ticks" aria-hidden="true">'+[ceiling,ceiling/2,0].map(v=>'<span>₱'+compact.format(v/100)+'</span>').join('')+
    '</div><div class="bars" role="img" aria-label="'+bars.map((v,i)=>'From '+labels[i]+': '+cash(v)).join('; ')+'">'+
    bars.map((v,i)=>'<div class="bar '+(v===peak?'peak':'')+'" style="height:'+v/ceiling*100+'%" title="From '+labels[i]+': '+cash(v)+'"></div>').join('')+
    '</div><div class="chart-labels" aria-hidden="true">'+labels.map(label=>'<span>'+label+'</span>').join('')+'</div>';
}
const pages = {
  overview:['Overview','A clear view of where your money goes.'],
  history:['History','Find and edit past transactions.'],
  budget:['Budget','Set a limit and see how much you have left.'],
  accounts:['Accounts','Track money you hold and money other people hold for you.']
};
const shortDate = new Intl.DateTimeFormat('en-PH',{month:'short',day:'numeric',timeZone:'UTC'});
const fullDate = new Intl.DateTimeFormat('en-PH',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const monthName = new Intl.DateTimeFormat('en-PH',{month:'long',year:'numeric',timeZone:'UTC'});
function accountOptions(select, selected, placeholder, exclude) {
  const options = accountsFor().filter(account=>account.id!==exclude).map(account=>new Option(account.name,account.id));
  if (placeholder) options.unshift(new Option(placeholder,''));
  select.replaceChildren(...options);
  if (options.some(option=>option.value===selected)) select.value = selected;
}
function appendBreakdown(container, title, detail, amount, action) {
  const row = document.createElement('div');
  row.className = 'breakdown-row';
  const label = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = title;
  label.append(name);
  if (detail) {
    const caption = document.createElement('small');
    caption.textContent = detail;
    label.append(caption);
  }
  const value = document.createElement('strong');
  value.className = 'amount';
  value.textContent = cash(amount);
  row.append(label,value);
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.textContent = 'Edit';
    button.setAttribute('aria-label','Edit '+title);
    button.onclick = action;
    row.append(button);
  }
  container.append(row);
}
function renderAccountBalances(container, through, editable) {
  container.replaceChildren();
  const totals = new Map(accountsFor().map(account=>[account.id,0]));
  for (const entry of state.entries) {
    if (entry.date > through) continue;
    const id = accountOf(entry);
    totals.set(id,totals.get(id)+balanceChange(entry,id));
    if (entry.type === 'transfer') totals.set(entry.destination,totals.get(entry.destination)+entry.cents);
  }
  for (const account of accountsFor()) {
    if (editable || !accountFilter || account.id === accountFilter) {
      appendBreakdown(container,account.name,accountKinds[account.kind],totals.get(account.id),editable ? ()=>editAccount(account) : null);
    }
  }
}
function renderSpending(entries, expense) {
  const totals = new Map();
  for (const entry of entries) {
    if (entry.type === 'expense') totals.set(entry.category,(totals.get(entry.category) ?? 0)+entry.cents);
  }
  const container = $('spending-categories');
  container.replaceChildren();
  if (!expense) container.innerHTML = '<p class="empty">No expenses to break down.</p>';
  for (const [category,value] of [...totals].sort((a,b)=>b[1]-a[1]).slice(0,5)) {
    appendBreakdown(container,category,Math.round(value/expense*100)+'% of spending',value);
  }
}
function render() {
  const hash = location.hash.slice(1);
  const page = Object.hasOwn(pages,hash) ? hash : 'overview';
  const history = page === 'history';
  $('title').textContent = pages[page][0];
  $('subtitle').textContent = pages[page][1];
  $('overview').hidden = page !== 'overview';
  const reporting = page === 'overview' || history;
  $('transactions').hidden = !reporting;
  $('budget').hidden = page !== 'budget';
  $('accounts').hidden = page !== 'accounts';
  $('report-filters').hidden = page === 'accounts';
  document.querySelectorAll('.report-field').forEach(label=>{label.hidden = !reporting;});
  $('report-caption').hidden = !reporting;
  const choosingRange = reporting && $('period-mode').value === 'range';
  document.querySelectorAll('.range-field').forEach(label=>{
    label.hidden = !choosingRange;
    label.querySelector('input').disabled = !choosingRange;
  });
  $('apply-range').hidden = !choosingRange;
  $('month-period').hidden = choosingRange;
  document.querySelectorAll('[data-page]').forEach(a=>a.dataset.page===page?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  $('month').value = month;
  $('previous').disabled = month === '1900-01';
  $('next').disabled = month === '9999-12';
  if (page === 'accounts') {
    renderAccountBalances($('account-list'),today,true);
    $('add-transfer').disabled = accountsFor().length < 2;
  }
  const monthEntries = state.entries.filter(e=>e.date.startsWith(month+'-'));
  const period = range ?? monthDates(month);
  accountOptions($('report-account'),accountFilter,'All accounts');
  const names = new Map(accountsFor().map(account=>[account.id,account.name]));
  $('report-caption').textContent = fullDate.format(new Date(period.start))+' – '+fullDate.format(new Date(period.end))+
    ' · '+(names.get(accountFilter) ?? 'All accounts and people');
  const entries = state.entries.filter(e=>e.date>=period.start && e.date<=period.end && accountMatches(e,accountFilter));
  const {income,expense} = summarize(entries);
  const opening = state.entries.reduce((total,entry)=>entry.date<period.start ? total+balanceChange(entry,accountFilter) : total,0);
  const adjustment = entries.reduce((total,entry)=>entry.type==='transfer'||entry.type==='opening' ? total+balanceChange(entry,accountFilter) : total,0);
  $('net').textContent = cash(opening+income-expense+adjustment);
  $('opening').textContent = cash(opening);
  $('monthly-net').textContent = cash(income-expense);
  $('income').textContent = cash(income);
  $('expense').textContent = cash(expense);
  $('adjustment-line').hidden = !adjustment;
  $('adjustment-label').textContent = accountFilter ? 'Starting balances and net transfers' : 'Starting balances added';
  $('adjustment').textContent = cash(adjustment);
  const entryCount = type=>{
    const count = entries.filter(entry=>entry.type===type).length;
    return count+' '+type+(count===1?' entry':' entries');
  };
  $('income-caption').textContent = entryCount('income');
  $('expense-caption').textContent = entryCount('expense');
  if (page === 'overview') {
    drawChart(entries,period,Boolean(range));
    $('account-caption').textContent = 'Balances through '+fullDate.format(new Date(period.end));
    renderAccountBalances($('overview-accounts'),period.end,false);
    renderSpending(entries,expense);
  }
  const limit = state.budgets[month];
  $('budget-caption').textContent = monthName.format(new Date(month+'-01'))+' · All accounts and people';
  $('budget-summary').innerHTML = $('budget-details').innerHTML = budgetMarkup(summarize(monthEntries).expense,limit);
  if (document.activeElement !== $('limit')) $('limit').value = limit ? (limit/100).toFixed(2) : '';
  if (page === 'budget') renderCategoryBudgets(monthEntries);
  $('demo').hidden = !state.entries.some(e=>e.demo) && !state.demoBudget;
  $('list-title').textContent = history?'Transaction history':'Recent transactions';
  $('filters').hidden = !history;
  $('view-all').hidden = history;
  if (!reporting) return;
  const query = $('search').value.trim().toLowerCase();
  const type = $('filter-type').value;
  const categorySelect = $('filter-category');
  const category = categorySelect.value;
  const available = [...new Set([...categoriesFor('expense'),...categoriesFor('income')])].sort();
  categorySelect.replaceChildren(new Option('All categories',''),...available.map(name=>new Option(name,name)));
  categorySelect.value = available.includes(category) ? category : '';
  const sorted = entries.sort((a,b)=>b.date.localeCompare(a.date));
  const shown = history ? sorted.filter(e=>(!type||e.type===type)&&(!categorySelect.value||e.category===categorySelect.value)&&
    [e.description,e.category,names.get(accountOf(e)),names.get(e.destination)].join(' ').toLowerCase().includes(query)) : sorted.slice(0,5);
  $('list-description').textContent = history ? shown.length+' of '+entries.length+' entries in this period' : 'Your latest activity in this period';
  $('rows').replaceChildren();
  for (const entry of shown) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'row';
    const incoming = entry.type === 'income' || entry.type === 'opening' || (entry.type === 'transfer' && entry.destination===accountFilter);
    const tile = categoryIcons.get(entry.category) || 'wallet';
    row.innerHTML = '<span class="tile '+(incoming?'green':tile==='home'?'blue':'orange')+'">'+icon(incoming?'downleft':tile)+'</span><span><strong></strong><small></small></span><strong class="amount '+(incoming?'positive':'')+'"></strong><span class="chevron">'+icon('right')+'</span>';
    row.querySelector('strong').textContent = entry.description;
    const source = names.get(accountOf(entry));
    const detail = entry.type === 'transfer' ? source+' → '+names.get(entry.destination) :
      (entry.category ?? 'Starting balance')+' · '+source;
    row.querySelector('small').textContent = detail+' · '+fullDate.format(new Date(entry.date))+(entry.demo?' · Example':'');
    row.querySelector('.amount').textContent = (entry.type==='transfer'&&!accountFilter?'':incoming?'+':'−')+cash(entry.cents);
    row.addEventListener('click',()=>openEditor(entry));
    $('rows').append(row);
  }
  if (!shown.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = entries.length ? 'No transactions match your filters.' : 'No transactions in this period.';
    $('rows').append(p);
  }
}
function changeMonth(step) {
  const [y,m] = month.split('-').map(Number);
  const date = new Date(y,m-1+step,1);
  month = date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
  render();
}
$('previous').onclick = ()=>changeMonth(-1);
$('next').onclick = ()=>changeMonth(1);
$('month').min = '1900-01';
$('month').max = '9999-12';
$('month').onchange = e=>{
  if (e.target.value && e.target.validity.valid) month = e.target.value;
  render();
};
$('period-mode').onchange = ()=>{
  if ($('period-mode').value === 'range') {
    range = monthDates(month);
    $('range-start').value = range.start;
    $('range-end').value = range.end;
  } else range = null;
  $('range-end').setCustomValidity('');
  render();
};
$('report-account').onchange = event=>{
  accountFilter = event.target.value;
  render();
};
$('range-start').oninput = $('range-end').oninput = ()=>$('range-end').setCustomValidity('');
$('report-filters').onsubmit = event=>{
  event.preventDefault();
  if ($('apply-range').hidden) return;
  const start = $('range-start').value;
  const end = $('range-end').value;
  if (!validDate(start) || !validDate(end) || end < start) {
    $('range-end').setCustomValidity('Choose an end date on or after the start date.');
    $('range-end').reportValidity();
    return;
  }
  range = {start,end};
  month = end.slice(0,7);
  render();
};
$('search').oninput = $('filter-type').onchange = $('filter-category').onchange = render;
window.addEventListener('hashchange',()=>{
  render();
  window.scrollTo(0,0);
});
const form = $('entry-form');
const fields = form.elements;
let editing;
function updateEntryFields(category, destination = fields.destination.value) {
  const type = fields.type.value;
  const transfer = type === 'transfer';
  const categorized = type === 'income' || type === 'expense';
  $('entry-account-label').textContent = transfer ? 'From' : 'Account or person';
  $('entry-destination').hidden = fields.destination.disabled = !transfer;
  $('entry-category').hidden = fields.category.disabled = !categorized;
  if (categorized) fields.category.replaceChildren(...categoriesFor(type).map(name=>new Option(name,name,false,name===category)));
  if (transfer) accountOptions(fields.destination,destination,'Choose a destination',fields.account.value);
}
function openEditor(entry, duplicate = false, type = 'expense') {
  editing = duplicate ? undefined : entry?.id;
  form.reset();
  fields.description.setCustomValidity('');
  $('editor-title').textContent = duplicate ? 'Duplicate transaction' : editing ? 'Edit transaction' : 'Add transaction';
  $('delete-entry').hidden = !editing;
  $('duplicate-entry').hidden = !editing;
  $('add-another').hidden = Boolean(editing);
  $('form-error').hidden = true;
  $('form-status').textContent = '';
  fields.type.value = entry?.type || type;
  fields.type.querySelector('[value="transfer"]').disabled = accountsFor().length < 2;
  accountOptions(fields.account,entry ? accountOf(entry) : accountFilter || mainAccount);
  updateEntryFields(entry?.category,entry?.destination ?? '');
  const period = range ?? monthDates(month);
  const date = location.hash === '#accounts' || (today >= period.start && today <= period.end) ? today : period.start;
  fields.date.value = editing ? entry.date : date;
  fields.amount.value = entry ? (entry.cents/100).toFixed(2) : '';
  fields.description.value = entry?.description || '';
  if (!$('editor').open) $('editor').showModal();
  fields.description.focus();
}
$('add').onclick = ()=>openEditor();
$('add-transfer').onclick = ()=>openEditor(undefined,false,'transfer');
$('duplicate-entry').onclick = ()=>{
  const entry = state.entries.find(row=>row.id===editing);
  if (entry) openEditor(entry,true);
};
$('close-editor').onclick = ()=>$('editor').close();
fields.type.onchange = ()=>updateEntryFields();
fields.account.onchange = ()=>updateEntryFields(fields.category.value);
fields.description.oninput = ()=>fields.description.setCustomValidity('');
form.onsubmit = e=>{
  e.preventDefault();
  const addAnother = !editing && e.submitter === $('add-another');
  $('form-error').hidden = true;
  $('form-status').textContent = '';
  const description = fields.description.value.trim();
  if (!description) {
    fields.description.setCustomValidity('Enter a description.');
    fields.description.reportValidity();
    return;
  }
  const type = fields.type.value;
  const account = fields.account.value;
  const destination = fields.destination.value;
  const cents = Math.round(Number(fields.amount.value)*100);
  const date = fields.date.value;
  if (!validDate(date) || !validCents(cents) || !accountsFor().some(item=>item.id===account) ||
      (type==='transfer' && (account===destination || !accountsFor().some(item=>item.id===destination)))) {
    $('form-error').textContent = 'Check the amount, date, and accounts before saving.';
    $('form-error').hidden = false;
    return;
  }
  const entry = {id:editing || newId(),description,type,account,cents,date,
    ...(type==='transfer' ? {destination} : type==='opening' ? {} : {category:fields.category.value})};
  const entries = editing ? state.entries.map(row=>row.id===editing?entry:row) : [entry,...state.entries];
  if (!commit({...state,entries})) {
    $('form-error').textContent = 'Could not save to this browser.';
    $('form-error').hidden = false;
    return;
  }
  if (range && (date < range.start || date > range.end)) {
    range = null;
    $('period-mode').value = 'month';
  }
  if (!range) month = date.slice(0,7);
  if (!accountMatches(entry,accountFilter)) accountFilter = '';
  if (addAnother) {
    fields.description.value = '';
    fields.amount.value = '';
    render();
    $('form-status').textContent = 'Transaction saved. Enter the next one.';
    fields.description.focus();
    return;
  }
  $('editor').close();
  render();
  $('add').focus();
  notify(editing?'Transaction updated.':'Transaction added.');
};
let deleted;
function clearUndo() {
  deleted = undefined;
  $('undo-banner').hidden = true;
}
$('delete-entry').onclick = ()=>{
  const index = state.entries.findIndex(row=>row.id===editing);
  if (index < 0) return;
  const entry = state.entries[index];
  if (commit({...state,entries:state.entries.filter(row=>row.id!==editing)})) {
    deleted = {entry,index};
    $('editor').close();
    render();
    $('undo-banner').hidden = false;
    $('undo-delete').focus();
  }
};
$('undo-delete').onclick = ()=>{
  if (!deleted) return;
  const entries = [...state.entries];
  entries.splice(deleted.index,0,deleted.entry);
  if (commit({...state,entries})) {
    clearUndo();
    render();
    $('add').focus();
    notify('Transaction restored.');
  }
};
$('dismiss-undo').onclick = ()=>{
  clearUndo();
  $('add').focus();
};
let editingAccount;
function resetAccountForm() {
  editingAccount = undefined;
  $('account-form').reset();
  $('account-name').setCustomValidity('');
  $('save-account').textContent = 'Add account';
  $('cancel-account').hidden = true;
}
function editAccount(account) {
  editingAccount = account.id;
  $('account-name').value = account.name;
  $('account-name').setCustomValidity('');
  $('account-kind').value = account.kind;
  $('save-account').textContent = 'Save changes';
  $('cancel-account').hidden = false;
  $('account-name').focus();
}
$('cancel-account').onclick = ()=>{
  resetAccountForm();
  $('account-name').focus();
};
$('account-name').oninput = ()=>$('account-name').setCustomValidity('');
$('account-form').onsubmit = event=>{
  event.preventDefault();
  const input = $('account-name');
  const name = input.value.trim();
  if (!name || accountsFor().some(item=>item.id!==editingAccount && categoryKey(item.name)===categoryKey(name))) {
    input.setCustomValidity(name ? 'An account or person already has this name.' : 'Enter a name.');
    input.reportValidity();
    return;
  }
  const account = {id:editingAccount || newId(),name,kind:$('account-kind').value};
  const accounts = editingAccount ? accountsFor().map(item=>item.id===account.id ? account : item) : [...accountsFor(),account];
  if (commit({...state,accounts})) {
    notify(editingAccount ? 'Account updated.' : 'Account added.');
    resetAccountForm();
    render();
  }
};
$('budget-form').onsubmit = e=>{
  e.preventDefault();
  const budgets = {...state.budgets,[month]:Math.round(Number($('limit').value)*100)};
  if (commit({...state,budgets,demoBudget:state.demoBudget===month?null:state.demoBudget})) {
    render();
    notify('Monthly budget saved.');
  }
};
$('category-form').onsubmit = event=>{
  event.preventDefault();
  const input = $('category-name');
  const name = input.value.trim();
  const type = $('category-type').value;
  if (!name || categoriesFor(type).some(category=>categoryKey(category)===categoryKey(name))) {
    input.setCustomValidity(name ? 'This category already exists.' : 'Enter a category name.');
    input.reportValidity();
    return;
  }
  const names = [...(state.customCategories?.[type] ?? []),name];
  if (commit({...state,customCategories:{...state.customCategories,[type]:names}})) {
    input.value = '';
    render();
    notify('Category added.');
  }
};
$('category-name').oninput = $('category-type').onchange = ()=>$('category-name').setCustomValidity('');
$('limit-category').onchange = ()=>render();
$('category-budget-form').onsubmit = event=>{
  event.preventDefault();
  const category = $('limit-category').value;
  const cents = Math.round(Number($('category-limit').value)*100);
  if (!validCents(cents) || !categoriesFor('expense').includes(category)) return;
  const limits = {...state.categoryLimits?.[month],[category]:cents};
  if (commit({...state,categoryLimits:{...state.categoryLimits,[month]:limits}})) {
    render();
    notify('Category limit saved.');
  }
};
$('clear-demo').onclick = ()=>{
  const budgets = {...state.budgets};
  if (state.demoBudget) delete budgets[state.demoBudget];
  if (commit({...state,budgets,demoBudget:null,entries:state.entries.filter(entry=>!entry.demo)})) {
    if (deleted?.entry.demo) clearUndo();
    render();
    notify('Examples cleared.');
  }
};
render();
