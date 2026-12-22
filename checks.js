'use strict';
// The adapters expose only directory checks and bounded reads of known files.
async function inspectProject(fs, runtime) {
  const results = [];
  const add = (level, title, advice) => results.push({level,title,advice});
  const exists = fs.exists;
  const pkg = await exists('package.json');
  const python = await exists('pyproject.toml') || await exists('requirements.txt');
  let recognized = pkg || python;
  for(const [file,label,marker,tip] of [
    ['Cargo.toml','Rust','Cargo.lock','Check the workspace root. Libraries sometimes omit Cargo.lock.'],
    ['go.mod','Go','go.sum','Modules without third-party dependencies may omit go.sum.'],
    ['pom.xml','Maven','mvnw','Check whether Maven is installed or a wrapper is provided.'],
    ['build.gradle','Gradle','gradlew','Check the workspace root for a Gradle wrapper.'],
    ['build.gradle.kts','Gradle Kotlin','gradlew','Check the workspace root for a Gradle wrapper.']
  ]) if(await exists(file)){
    recognized=true;
    const present=await exists(marker);
    add(present?'ok':'info',label+' project detected',present?marker+' found.':marker+' absent. '+tip);
  }
  if (!recognized) add('warn','No supported manifest','Select a Node.js, Python, Rust, Go, Maven or Gradle project root.');
  if(recognized && !await exists('.gitignore') && (await exists('.env') || await exists('node_modules',true) || await exists('.venv',true))){
    results.push({level:'warn',title:'Missing root .gitignore',advice:'Create ignore rules for .env, node_modules, .venv and Python caches. Already tracked files stay tracked.',repair:'.gitignore'});
  }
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
        if(typeof p.engines.node==='string' && /^\d+\.\d+\.\d+$/.test(p.engines.node) && !await exists('.nvmrc') && !await exists('.node-version'))
          results.push({level:'info',title:'Optional Node version file',advice:'Create .nvmrc from the exact engines.node version for version manager users.',repair:'.nvmrc',version:p.engines.node});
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
          let missing=0, checked=0, mismatches=0, compared=0;
          for (const key of deps.slice(0,300)) {
            if (!/^(?:@[\w-][\w.-]*\/)?[\w-][\w.-]*$/.test(key)) continue;
            checked++;
            if (!await exists('node_modules/'+key,true)) { missing++; continue; }
            const range=p.dependencies?.[key] ?? p.devDependencies?.[key];
            const manifest='node_modules/'+key+'/package.json';
            if(checked<=60 && typeof range==='string' && await exists(manifest)){
              try {
                const version=JSON.parse(await fs.read(manifest)).version;
                const verdict=typeof version==='string'?accepts(range,version):null;
                if(verdict!==null){ compared++; if(!verdict)mismatches++; }
              } catch { /* A missing or unreadable manifest cannot verify a version. */ }
            }
          }
          if (checked) add(missing?'warn':'ok',missing?missing+' of '+checked+' package folders absent':checked+' package folders present',missing?'Check for hoisting or omitted dev packages. '+hint:'Folder presence only. Only supported version ranges are compared separately.');
          if(compared) add(mismatches?'warn':'ok',mismatches+' mismatches in '+compared+' version checks','Compared supported ranges among the first 60 direct packages. Check intentional overrides before reinstalling.');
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
  if(range.includes('||')){
    const parts=range.split('||').map(s=>accepts(s.trim(),version));
    return parts.includes(true)?true:parts.includes(null)?null:false;
  }
  const prefix=/^([~^])(\d+)\.(\d+)\.(\d+)$/.exec(range);
  if(prefix){
    const floor=prefix.slice(2).map(Number);
    const upper=[...floor];
    const i=prefix[1]==='~'?1:floor[0]?0:floor[1]?1:2;
    upper[i]++;
    upper.fill(0,i+1);
    return accepts('>='+floor.join('.')+' <'+upper.join('.'),version);
  }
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
function repairText(row){
  if(row.repair==='.gitignore')return '.env\nnode_modules/\n.venv/\n__pycache__/\n';
  if(row.repair==='.nvmrc' && /^\d+\.\d+\.\d+$/.test(row.version))return row.version+'\n';
  throw Error('Unknown repair');
}
if (typeof module !== 'undefined') module.exports={inspectProject,accepts,repairText};
