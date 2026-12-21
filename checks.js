'use strict';
// The adapters expose only directory checks and bounded reads of known files.
async function inspectProject(fs, runtime) {
  const results = [];
  const add = (level, title, advice) => results.push({level,title,advice});
  const exists = fs.exists;
  const pkg = await exists('package.json');
  const python = await exists('pyproject.toml') || await exists('requirements.txt');
  if (!pkg && !python) add('warn','No supported manifest','Select the folder containing package.json, pyproject.toml or requirements.txt.');
  if (pkg) {
    let p;
    try { p = JSON.parse((await fs.read('package.json')).replace(/^\uFEFF/,'')); }
    catch { p = null; }
    if (!p || typeof p !== 'object' || Array.isArray(p)) {
      add('error','Cannot parse package.json','Check JSON syntax, file permissions and the 2 MiB size limit.');
    } else {
      add('ok','Node.js manifest','Parsed package.json.');
      const locks = [];
      for (const [file,tool] of Object.entries({'package-lock.json':'npm','npm-shrinkwrap.json':'npm','pnpm-lock.yaml':'pnpm','yarn.lock':'yarn','bun.lock':'bun','bun.lockb':'bun'}))
        if (await exists(file)) locks.push(tool);
      const declared = /^(npm|yarn|pnpm|bun)@/.exec(p.packageManager)?.[1];
      const managers = new Set([...locks,declared].filter(Boolean));
      const tool = managers.size === 1 ? [...managers][0] : null;
      if (managers.size > 1) add('warn','Conflicting package managers','Compare packageManager, lockfiles and CI before installing anything.');
      else if (!locks.length) add('warn','No lockfile','Check the workspace root before generating a lockfile.');
      else add('ok','Package manager detected',tool+' lockfile found.');
      let npmReady = false;
      if (tool === 'npm' && locks.length) {
        const file = await exists('npm-shrinkwrap.json') ? 'npm-shrinkwrap.json' : 'package-lock.json';
        try {
          const lock = JSON.parse((await fs.read(file)).replace(/^\uFEFF/, ''));
          const root = lock?.packages?.[''];
          if (!root || typeof root !== 'object' || Array.isArray(root)) {
            add('info','Lock comparison unavailable','Only modern npm lockfiles with a root package record can be compared.');
          } else {
            let changed = 0;
            for (const group of ['dependencies','devDependencies','optionalDependencies','peerDependencies']) {
              const left = p[group] ?? {};
              const right = root[group] ?? {};
              for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
                if (!Object.hasOwn(left,key) || !Object.hasOwn(right,key) || left[key] !== right[key]) changed++;
              }
            }
            npmReady = changed === 0;
            if (changed) add('warn','Dependency declarations differ',
              changed+' entries differ between package.json and the npm lock root. Review both files before regenerating the lock. Check for intentional overrides.');
            else add('ok','Root declarations match','The four dependency groups agree with the npm lock root. Nested packages were not checked.');
          }
        } catch {
          add('warn','Cannot compare npm lockfile','Check JSON syntax, permissions and the 2 MiB read limit.');
        }
      }
      if (p.engines?.node) {
        const verdict = runtime ? accepts(p.engines.node,runtime) : null;
        add(verdict === null?'info':verdict?'ok':'error',verdict===null?'Check Node.js version':verdict?'Node.js version matches':'Node.js version mismatch',
          verdict===null?'Compare node -v with engines.node in package.json. The CLI checks simple ranges.':verdict?'The current runtime satisfies engines.node.':'Switch to a version allowed by engines.node, then reinstall dependencies.');
      }
      const deps = Object.keys({...p.dependencies,...p.devDependencies});
      const modules = await exists('node_modules',true);
      const pnp = await exists('.pnp.cjs');
      if (deps.length && !pnp) {
        const install = tool==='npm' ? (npmReady?'npm ci':'') : tool?tool+' install':'';
        const hint = install?'After reviewing the project, run '+install+' from its install root.':'Check the documented install command at the workspace root.';
        if (!modules) add('warn','No local node_modules',hint+' Dependencies may be hoisted.');
        else {
          let missing=0, checked=0;
          for (const key of deps.slice(0,300)) {
            if (!/^(?:@[\w-][\w.-]*\/)?[\w-][\w.-]*$/.test(key)) continue;
            checked++;
            if (!await exists('node_modules/'+key,true)) missing++;
          }
          if (checked) add(missing?'warn':'ok',missing?missing+' of '+checked+' package folders absent':checked+' package folders present',missing?'Check for hoisting or omitted dev packages. '+hint:'Sampled direct dependencies only. Versions were not compared.');
          if (deps.includes('electron') && await exists('node_modules/electron',true) && !await exists('node_modules/electron/path.txt'))
            add('warn','Electron binary marker missing','Check installation logs and whether install scripts were disabled. Custom binary paths may be intentional.');
        }
      }
      const script = ['dev','start','serve'].find(k=>typeof p.scripts?.[k]==='string');
      if (script) add('info','Launch script found',tool?'Review scripts before running '+tool+' run '+script+'.':'Review the '+script+' script and confirm which package manager to use.');
      else add('info','No common launch script','Check the README for entry points. Libraries may have none.');
    }
  }
  if (python) {
    add('ok','Python project detected','A Python manifest is present.');
    const pythonLocks = [];
    for (const file of ['uv.lock','poetry.lock','pdm.lock','Pipfile.lock']) {
      if (await exists(file)) pythonLocks.push(file);
    }
    if (pythonLocks.length > 1) add('warn','Multiple Python lockfiles',
      pythonLocks.join(', ')+'. Check which tool the project uses before installing. Multiple lockfiles can be intentional.');
    else if (pythonLocks.length) add('info','Python lockfile found',pythonLocks[0]+' is present. Check the documented environment manager.');
    const env = await exists('.venv/pyvenv.cfg') || await exists('venv/pyvenv.cfg');
    add(env?'ok':'info',env?'Local virtual environment found':'No local virtual environment detected',env?'Confirm the selected interpreter before installing packages.':'Check for a managed environment first. For a standard setup use python -m venv .venv.');
  }
  if (await exists('.env.example') && !await exists('.env'))
    add('info','Environment template found','Check which settings are required. Keep local values private and out of Git.');
  const priority = {error:0,warn:1,info:2,ok:3};
  return results.sort((a,b)=>priority[a.level]-priority[b.level]);
}

// Unknown range syntax must never be treated as a failed check.
function accepts(range,version) {
  if (typeof range !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) return null;
  const current = version.split('.').map(Number);
  let result=true;
  for (const term of range.trim().split(/\s+/)) {
    const m = /^(>=|<|>|<=|=)?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(term);
    if (!m || (['>','<='].includes(m[1]) && !m[4])) return null;
    const target = m.slice(2).filter(x=>x!==undefined).map(Number);
    const diff = current.map((n,i)=>n-(target[i]??0)).find(Boolean)||0;
    result &&= ({'>=':diff>=0,'<':diff<0,'>':diff>0,'<=':diff<=0}[m[1]] ?? target.every((n,i)=>current[i]===n));
  }
  return result;
}
if (typeof module !== 'undefined') module.exports={inspectProject,accepts};
