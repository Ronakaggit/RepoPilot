'use strict';
function projectText(bytes){
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  if(text.includes('\0'))throw Error('Expected a UTF-8 text file');
  return text;
}
// The adapters expose only directory checks and bounded reads of known files.
async function inspectProject(fs, runtime, options={}) {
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
      validateManifest(p,add);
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
            npmReady = changed === 0 && !results.some(row=>row.level==='error');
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
      const deps = Object.keys({...p.dependencies,...p.devDependencies})
        .filter(key=>!Object.hasOwn(p.optionalDependencies||{},key));
      const modules = await exists('node_modules',true);
      const pnp = await exists('.pnp.cjs');
      if (deps.length && !pnp) {
        const install = tool==='npm' ? (npmReady?'npm ci':'') : tool?tool+' install':'';
        const hint = install?'After reviewing the project, run '+install+' from its install root.':'Check the documented install command at the workspace root.';
        if (!modules) add('warn','No local node_modules',hint+' Dependencies may be hoisted.'+namesFor(deps.slice(0,300).filter(validPackage),options,'Declared'));
        else {
          const missing=[], mismatches=[], incomplete=[];
          let checked=0, compared=0;
          for (const key of deps.slice(0,300)) {
            if (!validPackage(key)) continue;
            checked++;
            if (!await exists('node_modules/'+key,true)) { missing.push(key); continue; }
            const range=p.dependencies?.[key] ?? p.devDependencies?.[key];
            const manifest='node_modules/'+key+'/package.json';
            if(checked<=60 && typeof range==='string'){
              if(!await exists(manifest)){incomplete.push(key);continue;}
              try {
                const version=JSON.parse(await fs.read(manifest)).version;
                const verdict=typeof version==='string'?accepts(range,version):null;
                if(verdict!==null){
                  compared++;
                  if(!verdict){
                    const expected=/^[0-9.^~<>=|\s]+$/.test(range)?range.trim().replace(/\s+/g," ").slice(0,48):"manifest range";
                    mismatches.push(key+' ('+version.slice(0,32)+' installed, expected '+expected+')');
                  }
                }else if(typeof version!=='string')incomplete.push(key);
              } catch { incomplete.push(key); }
            }
          }
          if(incomplete.length)add('warn','Incomplete package metadata','Could not read '+incomplete.length+' installed package manifests. Check for a partial install or invalid JSON.'+namesFor(incomplete,options));
          if (checked) add(missing.length?'warn':'ok',missing.length?missing.length+' of '+checked+' package folders absent':checked+' package folders present',missing.length?'Check for hoisting or omitted dev packages. '+hint+namesFor(missing,options):'Folder presence only. Only supported version ranges are compared separately.');
          if(compared) add(mismatches.length?'warn':'ok',mismatches.length+' mismatches in '+compared+' version checks','Compared supported ranges among the first 60 direct packages. Check intentional overrides before reinstalling.'+namesFor(mismatches,options));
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
    const env=await exists('.venv/pyvenv.cfg')?'.venv':await exists('venv/pyvenv.cfg')?'venv':null;
    await pythonChecks(fs,env,add,options);
    add(env?'ok':'info',env?'Local virtual environment found':'No local virtual environment detected',env?'Confirm the selected interpreter before installing packages.':'Check for a managed environment first. For a standard setup use python -m venv .venv.');
  }
  if(options.env)await environmentChecks(fs,add);
  else if (await exists('.env.example') && !await exists('.env'))
    add('info','Environment template found','Check which settings are required. Keep local values private and out of Git.');
  const priority = {error:0,warn:1,info:2,ok:3};
  return results.sort((a,b)=>priority[a.level]-priority[b.level]);
}

// Unknown range syntax must never be treated as a failed check.
function accepts(range,version) {
  if (typeof range !== 'string' || range.length>512 || !/^\d+\.\d+\.\d+$/.test(version)) return null;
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
if (typeof module !== 'undefined') module.exports={projectText,directoryNames,inspectProject,accepts,repairText};

function validPackage(name){
  return name.length<=214 && /^(?:@[\w-][\w.-]*\/)?[\w-][\w.-]*$/.test(name);
}
function namesFor(items,options,label='Packages'){
  if(!options.details||!items.length)return '';
  return ' '+label+': '+items.slice(0,12).join(', ')+(items.length>12?' ...':'.');
}
function validateManifest(pkg,add){
  for(const field of ['dependencies','devDependencies','peerDependencies','optionalDependencies','scripts','engines']){
    const value=pkg[field];
    if(value===undefined)continue;
    if(!value || typeof value!=='object'||Array.isArray(value)||
       Object.values(value).some(v=>typeof v!=='string'||!v.trim())){
      add('error','Invalid '+field,'Use a JSON object with nonempty string values in package.json. Correct this section before installing.');
      delete pkg[field];
    }
  }
  if(pkg.packageManager!==undefined && (typeof pkg.packageManager!=='string'||!/^\S+@\S+$/.test(pkg.packageManager))){
    add('warn','Invalid packageManager','Specify a manager and version such as npm@10.9.0 in package.json.');
    delete pkg.packageManager;
  }
}
async function directoryNames(entries){
  const names=[];
  let count=0;
  for await(const entry of entries){
    if(++count>3000)throw Error('Directory limit');
    if(entry.kind==='directory'||entry.isDirectory?.())names.push(entry.name);
  }
  return names;
}

// Only simple, single-line assignments are supported. Never return values.
function envKeys(text){
  const keys=new Set();
  let duplicates=0;
  for(const line of text.split(/\r?\n/)){
    const m=/^\s*(?:export\s+)?([A-Za-z_]\w{0,127})\s*=/.exec(line);
    if(!m)continue;
    const value=line.slice(m[0].length).trimStart();
    if(["\"", "'",String.fromCharCode(96)].includes(value[0]) && value.indexOf(value[0],1)<0)throw Error();
    if(keys.has(m[1]))duplicates++;
    keys.add(m[1]);
  }
  return {keys,duplicates};
}
async function environmentChecks(fs,add){
  try{
    if(!await fs.exists('.env.example')){
      add('info','No .env.example','Provide a template with placeholder values to compare local keys.');
      return;
    }
    const template=envKeys(await fs.read('.env.example'));
    const local=envKeys(await fs.exists('.env')?await fs.read('.env'):'');
    const missing=[...template.keys].filter(key=>!local.keys.has(key));
    if(local.duplicates||template.duplicates)
      add('warn','Duplicate environment keys','Keep one assignment per key in each file to avoid conflicting settings.');
    if(!template.keys.size)add('info','No template keys detected','Use simple KEY=value lines in .env.example.');
    else if(missing.length)add('warn','Keys absent from .env',
      missing.length+' missing: '+missing.slice(0,12).join(', ')+'. Check shell or deployment settings before adding local values. Keep secrets out of Git.');
    else add('ok','Template keys present','Names match. Empty values and externally supplied settings were not validated.');
  }catch{add('warn','Environment comparison unavailable','Check file permissions and the 2 MiB read limit.');}
}

// Compare only simple Python release numbers. PEP 440 pads shorter releases with zeros.
function pythonAccepts(spec,version){
  if(spec.length>512||!/^\d{1,6}(?:\.\d{1,6}){0,2}$/.test(version))return null;
  const current=version.split('.').map(Number);
  let matches=true;
  for(const term of spec.split(',')){
    const m=/^(>=|<=|==|!=|<|>)\s*(\d{1,6}(?:\.\d{1,6}){0,2})$/.exec(term.trim());
    if(!m)return null;
    const target=m[2].split('.').map(Number);
    const diff=[0,1,2].map(i=>(current[i]||0)-(target[i]||0)).find(Boolean)||0;
    matches &&= {'>=':diff>=0,'<=':diff<=0,'==':diff===0,'!=':diff!==0,'<':diff<0,'>':diff>0}[m[1]];
  }
  return matches;
}
async function pythonChecks(fs,env,add,options){
  if(!env)return;
  try{
    const cfg=await fs.read(env+'/pyvenv.cfg');
    const version=/^version(?:_info)?[ \t]*=[ \t]*(\d+\.\d+\.\d+)(?:\.final\.0)?[ \t]*\r?$/m.exec(cfg)?.[1];
    if(version && await fs.exists('pyproject.toml')){
      const toml=await fs.read('pyproject.toml');
      let project=false;
      for(const line of toml.split(/\r?\n/)){
        if(line.trimStart().startsWith('['))project=/^\s*\[project\]\s*(?:#.*)?$/.test(line);
        const spec=project && /^\s*requires-python\s*=\s*(['"])([^'"]+)\1\s*(?:#.*)?$/.exec(line)?.[2];
        if(!spec)continue;
        const ok=pythonAccepts(spec,version);
        if(ok===null)add('info','Check Python version manually','Compare pyvenv.cfg with requires-python. This constraint is outside the supported subset.');
        else add(ok?'ok':'warn',ok?'Python version matches':'Python version mismatch',
          'Local Python '+version+' '+(ok?'satisfies ':'does not satisfy ')+spec.replace(/\s+/g,' ').slice(0,80)+'. '+(ok?'':'Select a compatible interpreter and recreate the virtual environment.'));
        break;
      }
    }
    if(!await fs.exists('requirements.txt'))return;
    const paths=[env+'/Lib/site-packages'];
    if(version)paths.push(env+'/lib/python'+version.split('.').slice(0,2).join('.')+'/site-packages');
    let site;
    for(const path of paths)if(await fs.exists(path,true)){site=path;break;}
    if(!site||!fs.directories){
      add('info','Python packages unchecked','No standard local site-packages folder found. Check the active environment.');
      return;
    }
    const normalize=s=>s.toLowerCase().replace(/[._-]+/g,'-');
    const installed=new Map();
    for(const dir of await fs.directories(site)){
      const m=/^([\w.]+)-([^-]+)\.dist-info$/i.exec(dir);
      if(m)installed.set(normalize(m[1]),m[2]);
    }
    const missing=[],wrong=[];
    let checked=0,skipped=0;
    for(const raw of (await fs.read('requirements.txt')).split(/\r?\n/)){
      const line=raw.split('#',1)[0].trim();
      if(!line)continue;
      if(line.length>512){skipped++;continue;}
      const m=/^([a-z0-9][a-z0-9._-]{0,127})\s*(.*)$/i.exec(line);
      if(!m||checked>=300||(m[2]&&pythonAccepts(m[2],'0')===null)){skipped++;continue;}
      const versionFound=installed.get(normalize(m[1]));
      if(!versionFound)missing.push(m[1]);
      else if(m[2]){
        const ok=pythonAccepts(m[2],versionFound);
        if(ok===null){skipped++;continue;}
        if(!ok)wrong.push(m[1]);
      }
      checked++;
    }
    if(missing.length)add('warn','Python packages absent locally',missing.length+' without local distribution metadata. Check shared packages and the active interpreter before installing.'+namesFor(missing,options));
    if(wrong.length)add('warn','Python package version mismatch',wrong.length+' outside requirements.txt constraints. Review pins and synchronize the intended environment.'+namesFor(wrong,options));
    if(checked&&!missing.length&&!wrong.length)add('ok','Python requirements matched',checked+' supported entries match local metadata.');
    if(skipped)add('info','Python requirements skipped',skipped+' unsupported or over-limit entries. Review markers, references and complex versions manually.');
  }catch{add('info','Python metadata unavailable','Check permissions, the 2 MiB file limit and the 3,000 entry directory limit.');}
}
