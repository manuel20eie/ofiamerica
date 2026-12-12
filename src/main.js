import './style.css';
import { api, MODE, flush, pendingCount } from './data.js';
import { registerSW } from 'virtual:pwa-register';

/* ---------- Utilidades de fecha y formato ---------- */
const MES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const MESL = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const pad = n => String(n).padStart(2,'0');
const iso = d => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const parse = s => { const [y,m,d]=s.split('-').map(Number); return new Date(y,m-1,d); };
let TODAY_ISO = iso(new Date());
const refreshToday = () => { TODAY_ISO = iso(new Date()); };
const diffDays = (a,b) => Math.round((parse(b)-parse(a))/86400000);
const fdate = s => { if(!s) return '—'; const d=parse(s); return d.getDate()+' '+MES[d.getMonth()]+' '+d.getFullYear(); };
const fshort = s => { if(!s) return '—'; const d=parse(s); return d.getDate()+' '+MES[d.getMonth()]; };
const clp = n => '$ '+Math.round(Number(n)||0).toLocaleString('es-CL');
const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const addMonths = (s,m) => { const d=parse(s); const day=d.getDate(); d.setDate(1); d.setMonth(d.getMonth()+m); const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate(); d.setDate(Math.min(day,last)); return iso(d); };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&0x3|0x8)).toString(16);}));
const okDate = v => { if(!/^\d{4}-\d{2}-\d{2}$/.test(v||'')) return false; const y=Number(v.slice(0,4)); return y>=1990 && y<=2100; };
const DATE_MSG = 'Una fecha está mal escrita: el año debe tener 4 dígitos (entre 1990 y 2100).';
// Revisa los campos de fecha de un formulario o ventana; devuelve el mensaje de error o null.
function badDates(root){ for(const x of root.querySelectorAll('input[type=date]')){ if(x.dataset.opt && x.value && Number(x.value.slice(0,4))<1000) x.value=''; if(x.value && !okDate(x.value)){ x.focus(); return DATE_MSG; } if(!x.value && x.validity && x.validity.badInput){ x.focus(); return DATE_MSG; } } return null; }
const limitDates = root => root.querySelectorAll('input[type=date]').forEach(x=>{ x.min='1990-01-01'; if(!x.max) x.max='2100-12-31'; });
const safeUrl = u => /^https?:\/\//i.test(u||'') ? u : '';

/* ---------- RUT chileno ---------- */
function rutDV(body){ let s=0,m=2; for(const ch of String(body).split('').reverse()){ s+=Number(ch)*m; m=m===7?2:m+1; } const r=11-(s%11); return r===11?'0':r===10?'K':String(r); }
// Devuelve el RUT formateado (12.345.678-9) o null si no es válido.
function normRut(v){
  const t=String(v||'').toUpperCase().replace(/[^0-9K]/g,'');
  if(t.length<2) return null; const body=t.slice(0,-1), dv=t.slice(-1);
  if(!/^\d{1,9}$/.test(body) || Number(body)<100000) return null;
  if(rutDV(body)!==dv) return null;
  return Number(body).toLocaleString('es-CL')+'-'+dv;
}
const rutKey = v => String(v||'').toUpperCase().replace(/[^0-9K]/g,'');

/* ---------- Íconos ---------- */
const I = {home:'home',board:'view_kanban',users:'group',move:'location_on',invoice:'receipt_long',report:'bar_chart',gear:'settings',search:'search',plus:'add',back:'chevron_left',check:'check',edit:'edit',clock:'schedule',alert:'warning',cal:'calendar_month',lock:'lock',dl:'download',more:'more_horiz',x:'close',out:'logout',phone:'smartphone',win:'desktop_windows',link:'link',trash:'delete',cloud:'cloud_off',sync:'sync',key:'key',person:'person',chat:'chat',wa:'chat',mail:'mail',gavel:'gavel',badge:'badge',person_search:'person_search',inbox:'inbox',copy:'content_copy',send:'send'};
const ico = (n,extra='') => { extra=extra.replace(/width:(\d+)px;height:\d+px;?/,'font-size:$1px;').replace(/stroke:[^;"]+;?/,''); return `<span class="ico" aria-hidden="true" ${extra}>${I[n]||n}</span>`; };
const LOGO = `<img src="${import.meta.env.BASE_URL}logo.png" width="34" height="34" alt="" style="flex:none">`;

/* ---------- Etapas ---------- */
const PM = {Anual:12,Semestral:6,Trimestral:3};
const TIPO = {A:'Cliente con empresa',B:'Cliente sin empresa',C:'Cambio de dirección',D:'Dado de baja'};
const TICO = {A:'domain',B:'add_business',C:'move_location',D:'person_off'};
const tipoTxt = t => TIPO[t]||t;
const DEF_SETTINGS = {plazo:3, anticipo:30, nuevaDir:'Membrillar 230', montos:{Anual:80910, Semestral:53940, Trimestral:0}, giros:'venta, ventas, comercialización, comercio al por menor, cripto, criptomonedas, bitcoin, activos digitales, casa de cambio', correoSueltos:[]};
const ST = {
  transf:{l:'Transferencia confirmada',w:'ofi'},
  esp_empresa:{l:'Esperando que constituya la empresa',w:'cli'},
  sol_datos:{l:'Datos para el contrato solicitados',w:'cli'},
  datos_ok:{l:'Datos recibidos',w:'ofi'},
  contrato_env:{l:'Contrato enviado, con pasos para firmar',w:'cli'},
  observ:{l:'Observaciones del cliente',w:'ofi'},
  firma_cli:{l:'Firmado por el cliente',w:'ofi'},
  firma_ofi:{l:'Firmado por OfiAmérica',w:'ofi'},
  firma_doc:{l:'Firmado por OfiAmérica y documentación enviada',w:'ofi'},
  rech_ab:{l:'El SII rechazó la acreditación del domicilio',w:'ofi'},
  doc_env:{l:'Documentación enviada · trámite en el SII',w:'sii'},
  aprobado:{l:'Dirección aprobada por el SII',w:'ofi'},
  facturado:{l:'Facturado · caso cerrado',w:null,fin:true},
  por_contactar:{l:'Por contactar sobre el cambio',w:'ofi'},
  contactado:{l:'Contactado, esperando respuesta',w:'cli'},
  acepta:{l:'Acepta el cambio',w:'ofi'},
  contrato_env_c:{l:'Nuevo contrato enviado (mismas condiciones)',w:'cli'},
  firmado_c:{l:'Contrato firmado por ambas partes',w:'cli'},
  clave:{l:'Clave de acceso recibida',w:'ofi'},
  sii_c:{l:'Solicitud enviada al SII · esperando respuesta',w:'sii'},
  sii_rech:{l:'El SII rechazó la solicitud',w:'ofi'},
  cambiado:{l:'Dirección aprobada por el SII',w:'ofi'},
  notificado:{l:'Cliente notificado · caso cerrado',w:null,fin:true},
  baja:{l:'Baja registrada',w:null,fin:true}
};
const SHORT = {transf:'Transferencia',esp_empresa:'Esperando empresa',sol_datos:'Datos solicitados',datos_ok:'Datos recibidos',contrato_env:'Contrato enviado',observ:'Observaciones',firma_cli:'Firmó cliente',firma_ofi:'Firmó OfiAmérica',firma_doc:'Por facturar',rech_ab:'Rechazo SII',doc_env:'Trámite SII',aprobado:'Aprobado SII',facturado:'Facturado',por_contactar:'Por contactar',contactado:'Contactado',acepta:'Acepta',contrato_env_c:'Contrato enviado',firmado_c:'Firmado',clave:'Clave recibida',sii_c:'Esperando SII',sii_rech:'Rechazo SII',cambiado:'Aprobado SII',notificado:'Notificado',baja:'Baja'};
const stLabel = k => k==='cambiado' ? 'SII aprobó el cambio a '+S.set.nuevaDir : (ST[k]?ST[k].l:k);
const ORDER_A = ['transf','sol_datos','datos_ok','contrato_env','observ','firma_cli','firma_doc','rech_ab','facturado'];
// Camino anterior del caso A (con pasos del SII): solo para clientes que ya iban en él.
const ORDER_A_OLD = ['transf','sol_datos','datos_ok','contrato_env','observ','firma_cli','firma_ofi','doc_env','aprobado','facturado'];
const OLD_KEYS = ['firma_ofi','doc_env','aprobado'];
const ORDER_B = ['transf','esp_empresa','sol_datos','datos_ok','contrato_env','observ','firma_cli','firma_doc','rech_ab','facturado'];
const ORDER_B_OLD = ['transf','esp_empresa','sol_datos','datos_ok','contrato_env','observ','firma_cli','firma_ofi','doc_env','aprobado','facturado'];
const ORDER_C = ['por_contactar','contactado','acepta','contrato_env_c','firmado_c','clave','sii_c','sii_rech','cambiado','notificado'];
const LOOPS = ['observ','sii_rech','rech_ab'];
const startStages = t => (t==='A'?ORDER_A:t==='B'?ORDER_B:ORDER_C).filter(k=>!LOOPS.includes(k)&&k!=='facturado');
const isOld = c => (c.hist||[]).some(h=>OLD_KEYS.includes(h.k));
const orderFor = c => c.tipo==='A'?(isOld(c)?ORDER_A_OLD:ORDER_A):c.tipo==='B'?(isOld(c)?ORDER_B_OLD:ORDER_B):ORDER_C;
const ACTIONS = {
  transf: c => c.tipo==='B' ? [{l:'Esperar que constituya la empresa',to:'esp_empresa'}] : [{l:'Envié el correo pidiendo los datos',to:'sol_datos'}],
  esp_empresa: () => [{l:'La empresa ya existe: ingresar RUT',to:'sol_datos',modal:'rut'}],
  sol_datos: () => [{l:'El cliente envió los datos',to:'datos_ok'}],
  datos_ok: () => [{l:'Envié el contrato con los pasos para firmar',to:'contrato_env'}],
  contrato_env: () => [{l:'El cliente firmó',to:'firma_cli'},{l:'El cliente envió observaciones',to:'observ',sec:true}],
  observ: () => [{l:'Corregí y reenvié el contrato',to:'contrato_env'}],
  firma_cli: c => (c.tipo==='A'||c.tipo==='B') ? [{l:'Firmé por OfiAmérica y envié la documentación',to:'firma_doc'}] : [{l:'Firmé por OfiAmérica',to:'firma_ofi'}],
  firma_doc: () => [{l:'Registrar factura',to:'facturado',modal:'factura'},{l:'El SII rechazó la acreditación',to:'rech_ab',sec:true,modal:'rech'}],
  rech_ab: () => [{l:'Corregí (firma nueva) y reenvié la documentación',to:'firma_doc'}],
  firma_ofi: () => [{l:'Envié la documentación complementaria',to:'doc_env'}],
  doc_env: () => [{l:'El SII aprobó la dirección',to:'aprobado'}],
  aprobado: () => [{l:'Registrar factura',to:'facturado',modal:'factura'}],
  por_contactar: () => [{l:'Lo contacté por el cambio',to:'contactado'}],
  contactado: () => [{l:'Acepta el cambio',to:'acepta'},{l:'No acepta',to:'baja',modal:'baja',bt:'No acepta el cambio',sec:true},{l:'No renueva',to:'baja',modal:'baja',bt:'No renueva',sec:true}],
  acepta: () => [{l:'Envié el nuevo contrato',to:'contrato_env_c'}],
  contrato_env_c: () => [{l:'Ambas partes firmaron',to:'firmado_c'}],
  firmado_c: () => [{l:'Recibí la clave del cliente',to:'clave',modal:'clave'}],
  clave: () => [{l:'Envié al SII la solicitud de cambio a '+S.set.nuevaDir,to:'sii_c'}],
  sii_c: () => [{l:'El SII aprobó el cambio',to:'cambiado'},{l:'El SII rechazó la solicitud',to:'sii_rech',sec:true,modal:'rech'}],
  sii_rech: () => [{l:'Corregí y reenvié la solicitud al SII',to:'sii_c'}],
  cambiado: () => [{l:'Avisé al cliente que su dirección está actualizada',to:'notificado'}]
};
const WHO = {ofi:'Te toca a ti',cli:'Espera al cliente',sii:'Espera al SII'};
const POR_FIRMAR = ['contrato_env','observ','contrato_env_c'];
const SIN_RESP = ['esp_empresa','sol_datos','contactado','firmado_c'];

/* ---------- Estado ---------- */
const lsGet = (k,d) => { try{ const v=localStorage.getItem(k); return v==null?d:v; }catch(_){ return d; } };
const lsSet = (k,v) => { try{ localStorage.setItem(k,v); }catch(_){} };
const S = { clients:[], prospects:[], set:JSON.parse(JSON.stringify(DEF_SETTINGS)), user:null, loaded:false, boardSet:'AB', tipOff:lsGet('ofi-tipoff','')==='1', theme:lsGet('ofi-theme','system') };

// Clientes A/B que iban en el camino antiguo (pasos del SII) y aún no se facturan:
// pasan a la etapa nueva "Firmado por OfiAmérica y documentación enviada".
function migrateAB(c){
  if((c.tipo!=='A'&&c.tipo!=='B')||!OLD_KEYS.includes(c.stage)) return false;
  const i=c.hist.findIndex(h=>OLD_KEYS.includes(h.k)); if(i<0) return false;
  const f=c.hist[c.hist.length-1].f;
  c.hist=c.hist.slice(0,i).concat([{k:'firma_doc',f}]); c.stage='firma_doc';
  return true;
}
// Fechas del contrato del formulario (transferencia, inicio, aceptación, anexo).
const MAX_ANEXOS = 4;
function anexosOf(c){ const a=Array.isArray(c.anexos)?c.anexos.slice(0,MAX_ANEXOS):(c.fAnexo?[c.fAnexo]:[]); while(a.length<MAX_ANEXOS) a.push(''); return a; }
const anexosList = c => anexosOf(c).map((f,i)=>({n:i+1,f})).filter(x=>x.f);
function applyDates(c,g){
  const has=id=>!!document.getElementById('f-'+id);
  if(has('tf')){ const tf=g('tf'), tr=g('tr'); c.transf=(tf||tr)?{f:tf,ref:tr}:((c.tipo==='A'||c.tipo==='B')?{f:'',ref:''}:null); }
  if(has('kini')){ const kini=g('kini'); const k=curK0(c);
    if(kini){ if(k) k.inicio=kini; else c.contratos.push({inicio:kini,periodo:c.periodo||'Anual',renov:[],pa:null,folio:'',monto:c.monto,manual:true}); }
    else if(k && k.manual && !k.folio && !(k.renov||[]).length) c.contratos.pop(); }
  if(has('facepta')){ c.fAcepta=g('facepta'); const hi=c.hist.findIndex(x=>x.k==='acepta'); if(hi>=0&&c.fAcepta){ c.hist[hi].f=c.fAcepta; for(let i=0;i<hi;i++) if(c.hist[i].f>c.fAcepta) c.hist[i].f=c.fAcepta; } }
  if(has('fanexo1')){ c.anexos=[1,2,3,4].map(i=>g('fanexo'+i)); c.fAnexo=c.anexos[0]||''; }
}
function normClient(c){
  const n=normClient0(c); if(migrateAB(n)) n._mig=true; return n;
}
function normClient0(c){
  return Object.assign({tipo:'A',origen:'nuevo',razon:'',fantasia:'',giro:'',rut:'',rep:'',repRut:'',repDir:'',repComuna:'',repEC:'',repOficio:'',contacto:'',email:'',tel:'',dirAnt:'',clienteDesde:'',plan:'',monto:0,periodo:'Anual',transf:null,obs:'',obsF:'',enlace:'',hist:[{k:'transf',f:TODAY_ISO}],stage:'transf',notas:[],factura:null,baja:null,clave:false,contratos:[],susp:false,wa:'',intermediario:'',claveF:'',claveBorrada:'',claveAviso:''},c,
    {anexos:anexosOf(c), notas:Array.isArray(c.notas)?c.notas:[], pagos:Array.isArray(c.pagos)?c.pagos:[], peticiones:Array.isArray(c.peticiones)?c.peticiones:[], correo:Array.isArray(c.correo)?c.correo:[], rechazos:Array.isArray(c.rechazos)?c.rechazos:[], contratos:Array.isArray(c.contratos)?c.contratos.map(k=>Object.assign({renov:[],pa:null,folio:'',monto:0},k)):[], hist:Array.isArray(c.hist)&&c.hist.length?c.hist:[{k:c.stage||'transf',f:TODAY_ISO}]});
}
const me = () => { if(!S.user) return ''; if(S.user.name) return S.user.name; const n=S.user.email.split('@')[0].split(/[._-]/)[0]; return n.charAt(0).toUpperCase()+n.slice(1); };
const initials = () => { const n=me().trim(); if(!n) return '·'; const p=n.split(/\s+/); return ((p[0]||'')[0]+((p[1]||'')[0]||'')).toUpperCase(); };

function save(c){
  delete c._mig; c.updatedAt = new Date().toISOString(); c.updatedBy = S.user ? S.user.email : '';
  api.saveClient(c).then(ok=>{ if(!ok){ toast('Sin conexión: el cambio quedó guardado en este equipo y se enviará al volver internet.'); updateSync(); } });
}
function saveSettings(){ api.saveSettings(S.set).then(ok=>{ if(!ok) toast('Sin conexión: los ajustes se enviarán al volver internet.'); }); }
const note = (c,f,t) => c.notas.push({f,t,by:S.user?S.user.email:''});

/* ---------- Cálculos ---------- */
const byId = id => S.clients.find(c=>c.id===id);
const last = c => c.hist[c.hist.length-1];
const daysIn = c => Math.max(0,diffDays(last(c).f, TODAY_ISO));
const isFin = c => !!(ST[c.stage]&&ST[c.stage].fin);
const isLate = c => !isFin(c) && c.stage!=='por_contactar' && daysIn(c) > S.set.plazo;
const waitOf = c => ST[c.stage]?ST[c.stage].w:null;
const nombre = c => c.razon||'(sin nombre)';
const kVencOrig = k => addMonths(k.inicio, PM[k.periodo]||12);
const kVenc = k => k.renov.length ? k.renov[k.renov.length-1].venc : kVencOrig(k);
function kStat(k){ if(k.pa&&k.pa.env) return 'susp'; if(k.pa&&k.pa.pend) return 'pa'; const d=diffDays(TODAY_ISO,kVenc(k)); return d<0?'venc':d<=S.set.anticipo?'porv':'vig'; }
const KST = {vig:['Vigente','ok'],porv:['Por vencer','warn'],venc:['Vencido','bad'],pa:['PA pendiente','bad'],susp:['Suspendido','']};
const curK = c => c.contratos.length ? c.contratos[c.contratos.length-1] : null;
const cStat = c => { const k=curK(c); return k?kStat(k):null; };
const kPill = k => { const s=kStat(k); return `<span class="pill ${KST[s][1]}">${KST[s][0]}</span>`; };
const vence = c => { const k=curK(c); return k?kVenc(k):null; };
const diasVence = c => { const v=vence(c); return v? diffDays(TODAY_ISO,v):null; };
const venceTxt = c => { if(c.tipo==='D') return ''; const d=diasVence(c); if(d===null) return ''; return d>1?'Vence en '+d+' días':d===1?'Vence mañana':d===0?'Vence hoy':d===-1?'Venció ayer':'Vencido hace '+(-d)+' días'; };
const venceCls = c => { const d=diasVence(c); return d===null?'':d<0?'bad':d<=S.set.anticipo?'warn':'ok'; };
const curK0 = c => c && Array.isArray(c.contratos) && c.contratos.length ? c.contratos[c.contratos.length-1] : null;
const fAcepta = c => { if(!c) return ''; if(c.fAcepta) return c.fAcepta; const h=(c.hist||[]).find(x=>x.k==='acepta'); return h?h.f:''; };
// Historial de pagos: pago inicial, renovaciones y otros pagos registrados a mano.
function pagosOf(c){
  const out=[];
  if(c.factura) out.push({f:(c.transf&&c.transf.f)||c.factura.f,concepto:'Pago inicial'+(c.transf&&c.transf.ref?' · transferencia '+c.transf.ref:''),folio:c.factura.num,monto:Number(c.factura.monto)||0});
  else if(c.transf&&c.transf.f) out.push({f:c.transf.f,concepto:'Pago inicial'+(c.transf.ref?' · transferencia '+c.transf.ref:''),folio:'',monto:null});
  (c.contratos||[]).forEach((k,ki)=>(k.renov||[]).forEach((rv,ri)=>out.push({f:rv.f,concepto:'Renovación'+(rv.anexo?' · anexo '+rv.anexo:'')+((c.contratos.length>1)?' del contrato '+(ki+1):'')+' · hasta el '+fdate(rv.venc),folio:rv.folio||'',monto:Number(rv.monto)||0})));
  (c.pagos||[]).forEach((pg,i)=>out.push({f:pg.f,concepto:pg.concepto||'Otro pago',folio:pg.folio||'',monto:Number(pg.monto)||0,nota:pg.nota||'',i}));
  return out.sort((a,b)=>(b.f||'').localeCompare(a.f||''));
}
const esCerrado = c => ['A','B','C'].includes(c.tipo) && (c.stage==='facturado'||c.stage==='notificado');
const alDia = c => !!(curK(c) && cStat(c)==='vig');
const cerrPill = c => { const s=cStat(c); return !s?'<span class="pill warn">Sin contrato registrado</span>':s==='vig'?'<span class="pill ok">Al día</span>':`<span class="pill ${KST[s][1]}">${KST[s][0]}</span>`; };
const porVencer = c => c.tipo!=='D' && cStat(c)==='porv';
const sinContacto = c => !c.email && !c.tel;
const paDias = k => diffDays(k.pa.pend, TODAY_ISO);
const enProceso = c => c.origen==='existente' && !c.susp;
const DATOS_CONTRATO = [['razon','Razón social'],['rut','RUT de la empresa'],['giro','Actividad económica'],['rep','Nombre del representante'],['repRut','RUT del representante'],['repDir','Dirección del representante'],['repComuna','Comuna'],['repEC','Estado civil'],['repOficio','Oficio u ocupación'],['tel','Teléfono'],['email','Correo'],['periodo','Duración del plan']];
const faltan = c => DATOS_CONTRATO.filter(([k])=>!c[k] || (k==='razon'&&String(c.razon).startsWith('Por constituir'))).map(([,l])=>l);
const datosPill = c => { const f=faltan(c); return f.length? `<span class="pill warn" title="Faltan: ${esc(f.join(', '))}">Datos de contrato: faltan ${f.length}</span>` : '<span class="pill ok">Datos de contrato completos</span>'; };
const contactoPill = c => sinContacto(c) ? '<span class="pill warn">Sin contacto</span>' : '';
const colOfStage = k => k==='observ'?'contrato_env':k==='sii_rech'?'sii_c':k==='rech_ab'?'firma_doc':k;
const sinFacturar = () => S.clients.filter(c=>c.stage==='aprobado'||c.stage==='firma_doc');
const listoDesde = c => (c.stage==='firma_doc'?'Documentación enviada el ':'Aprobada el ')+fdate(last(c).f);
const atrasados = () => S.clients.filter(isLate).sort((a,b)=>daysIn(b)-daysIn(a));
const activos = () => S.clients.filter(c=>!isFin(c) && c.stage!=='por_contactar');
const stageAt = (c,d) => { let s=null; for(const h of c.hist){ if(h.f<=d) s=h.k; } return s; };
function respuesta(c){
  if(c.origen!=='existente') return null;
  if(c.tipo==='D') return c.baja && c.baja.t==='No renueva' ? 'norenueva' : 'noacepta';
  if(c.stage==='por_contactar') return 'pend';
  if(c.stage==='contactado') return 'sinresp';
  return 'acepta';
}
const RESP = {acepta:['Acepta','ok','var(--ok)'],noacepta:['No acepta','bad','var(--bad)'],norenueva:['No renueva','warn','var(--warn)'],sinresp:['Sin respuesta','acc','var(--accent)'],pend:['Sin contactar','','var(--line-2)']};
const antig = d => { if(!d) return ''; const a=parse(d), t=parse(TODAY_ISO); let m=(t.getFullYear()-a.getFullYear())*12+t.getMonth()-a.getMonth(); if(t.getDate()<a.getDate()) m--; if(m<0) return ''; const y=Math.floor(m/12), r=m%12; return y? y+(y===1?' año':' años')+(r?' y '+r+(r===1?' mes':' meses'):'') : r? r+(r===1?' mes':' meses') : 'menos de un mes'; };
const montoDe = per => Number(S.set.montos && S.set.montos[per]) || 0;

/* ---------- Piezas de interfaz ---------- */
const tchip = t => `<span class="tchip t${t}" title="${TIPO[t]}" aria-label="${TIPO[t]}"><span class="ico" aria-hidden="true">${TICO[t]||'person'}</span></span>`;
function daysPill(c){ if(isFin(c)) return ''; if(c.stage==='por_contactar') return ''; const d=daysIn(c);
  return `<span class="pill ${isLate(c)?'bad':d>=S.set.plazo?'warn':''}" title="Días corridos en esta etapa">${ico('clock','style="width:12px;height:12px"')}${d===0?'hoy':d+' d'}</span>`; }
function whoPill(c){ const w=waitOf(c); if(!w) return '';
  return `<span class="pill ${w==='ofi'?'acc':''}">${WHO[w]}</span>`; }
function stagePill(c){
  if(c.stage==='facturado'||c.stage==='notificado') return `<span class="pill ok"><span class="d"></span>${SHORT[c.stage]}</span>`;
  if(c.stage==='baja') return `<span class="pill">${esc(c.baja?c.baja.t:'Baja')}</span>`;
  return `<span class="pill"><span class="d" style="color:var(--t${c.tipo})"></span>${SHORT[c.stage]}</span>`; }
function clientRow(c,right){
  return `<a class="row" href="#cliente-${c.id}">${tchip(c.tipo)}<div class="main-t"><div class="t">${esc(nombre(c))}</div><div class="s">${esc(stLabel(c.stage))}${c.contacto||c.rep?' · '+esc(c.contacto||c.rep):''}</div></div><div class="r">${right||''}</div></a>`; }

/* ---------- Vistas ---------- */
const V = {};
V.inicio = () => {
  const at=atrasados(), sf=sinFacturar(), pv=S.clients.filter(porVencer).sort((a,b)=>diasVence(a)-diasVence(b));
  const pf=S.clients.filter(c=>POR_FIRMAR.includes(c.stage));
  const pend=S.clients.filter(c=>c.stage==='por_contactar').length;
  const paL=S.clients.filter(c=>cStat(c)==='pa').sort((a,b)=>paDias(curK(b))-paDias(curK(a)));
  const vencL=S.clients.filter(c=>cStat(c)==='venc');
  const incompl=S.clients.filter(c=>c.stage==='datos_ok' && faltan(c).length);
  const act=[]; S.clients.forEach(c=>c.hist.forEach((h,i)=>{ if(i>0||c.origen==='nuevo') act.push({c,h}); }));
  act.sort((a,b)=>b.h.f.localeCompare(a.h.f));
  const vacio = !S.clients.length;
  const P=S.set.plazo;
  return top('Hola'+(me()?', '+esc(me().split(' ')[0]):''), `<span class="pill hide-sm">${ico('cal','style="width:12px;height:12px"')}${fdate(TODAY_ISO)}</span>`) + `<div class="content">
  ${vacio?`<section class="card" style="border-color:var(--accent)"><div class="bd" style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;padding:20px">
    ${ico('person','style="width:34px;height:34px;color:var(--accent)"')}<div style="flex:1;min-width:220px"><b style="font-size:16px">Aún no hay clientes registrados</b><div style="color:var(--muted);font-size:13px;margin-top:2px">Empieza registrando el primero: un cliente con empresa, uno sin empresa o un cliente existente que se cambia a ${esc(S.set.nuevaDir)}.</div></div>
    <a class="btn pri" href="#nuevo">${ico('plus')}Registrar el primer cliente</a></div></section>`:''}
  <div class="kpis">
    <a class="kpi" href="#tablero"><span class="l">Casos en curso</span><span class="v">${activos().length}</span><span class="n">sin contar los ${pend} por contactar</span></a>
    <a class="kpi ${at.length?'bad':''}" href="#tablero-atrasados"><span class="l">Atrasados</span><span class="v">${at.length}</span><span class="n">más de ${P} días sin moverse</span></a>
    <a class="kpi warn" href="#tablero"><span class="l">Por firmar</span><span class="v">${pf.length}</span><span class="n">contrato enviado</span></a>
    <a class="kpi ${sf.length?'warn':''}" href="#facturacion"><span class="l">Pendientes de facturar</span><span class="v">${sf.length}</span><span class="n">listos para facturar</span></a>
    <a class="kpi" href="#contratos-porv"><span class="l">Contratos por vencer</span><span class="v">${pv.length}</span><span class="n">en ${S.set.anticipo} días o menos</span></a>
    <a class="kpi ${paL.some(c=>paDias(curK(c))>P)?'bad':''}" href="#contratos-pa"><span class="l">PA pendientes</span><span class="v">${paL.length}</span><span class="n">${paL.filter(c=>paDias(curK(c))>P).length} con más de ${P} días</span></a>
  </div>
  ${S.tipOff||vacio?'':`<section class="card" style="border-color:var(--accent)"><div class="bd" style="display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start">
    <div style="flex:1;min-width:220px"><b>Cómo se trabaja día a día</b><ol style="margin:6px 0 0;padding-left:18px;color:var(--muted);font-size:13px;display:flex;flex-direction:column;gap:3px">
      <li><b style="color:var(--fg)">Registrar:</b> botón <a class="link" href="#nuevo">+ Nuevo cliente</a> (nuevo con o sin empresa, o cliente existente).</li>
      <li><b style="color:var(--fg)">Avanzar:</b> botón <b style="color:var(--fg)">Avanzar</b> en cada tarjeta del Tablero y en Atrasados, o "Siguiente paso" dentro de la ficha. La fecha queda guardada sola.</li>
      <li><b style="color:var(--fg)">Actualizar:</b> en la ficha, "Editar datos", notas en la bitácora, "Cambiar etapa" para corregir y "Agregar contrato" o "Renovar".</li></ol></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn pri" href="#nuevo">${ico('plus')}Nuevo cliente</a><a class="btn" href="#tablero">Ir al tablero</a><button class="btn ghost sm" data-act="tipoff">Ocultar</button></div></div></section>`}
  ${incompl.length?`<div class="lock">${ico('alert')}<span><b>${incompl.length===1?'1 cliente':incompl.length+' clientes'} en "Datos recibidos" con datos de contrato incompletos:</b> ${incompl.map(c=>`<a class="link" href="#cliente-${c.id}">${esc(nombre(c))}</a> (faltan ${faltan(c).length})`).join(', ')}.</span></div>`:''}
  <div class="g2">
    <section class="card"><div class="hd">${ico('alert','style="color:var(--bad)"')}<h2>Atrasados</h2><span class="sub">del más antiguo al más reciente</span><span class="sp"></span><a class="link" href="#tablero-atrasados">Ver todos</a></div>
      <div class="list">${at.slice(0,7).map(c=>`<div class="row" data-go="cliente-${c.id}" style="cursor:pointer">${tchip(c.tipo)}<div class="main-t"><div class="t">${esc(nombre(c))}</div><div class="s">${esc(stLabel(c.stage))}</div></div><div class="r"><span class="hide-sm">${whoPill(c)}</span>${daysPill(c)}<button class="btn sm" data-act="quick" data-id="${c.id}">Avanzar</button></div></div>`).join('')||'<div class="empty">No hay casos atrasados.</div>'}</div></section>
    <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
      <section class="card"><div class="hd">${ico('invoice','style="color:var(--warn)"')}<h2>Pendientes de facturar</h2><span class="sp"></span><a class="link" href="#facturacion">Ir a facturación</a></div>
        <div class="list">${sf.map(c=>`<div class="row">${tchip(c.tipo)}<a class="main-t" href="#cliente-${c.id}" style="text-decoration:none;color:inherit"><div class="t">${esc(nombre(c))}</div><div class="s">${listoDesde(c)} · ${clp(c.monto)}</div></a><div class="r"><button class="btn sm pri" data-act="factura" data-id="${c.id}">Facturar</button></div></div>`).join('')||'<div class="empty">No hay casos pendientes de facturar.</div>'}</div></section>
      <section class="card"><div class="hd">${ico('cal','style="color:var(--accent)"')}<h2>Contratos por vencer</h2><span class="sp"></span><a class="link" href="#contratos-porv">Ver todos</a></div>
        <div class="list">${pv.slice(0,4).map(c=>clientRow(c,`<span class="pill ${diasVence(c)<=14?'warn':''}">Vence en ${diasVence(c)} d</span>`)).join('')||'<div class="empty">Ningún contrato vence pronto.</div>'}</div></section>
      <section class="card"><div class="hd">${ico('lock','style="color:var(--bad)"')}<h2>Petición Administrativa al SII</h2><span class="sp"></span><a class="link" href="#contratos-pa">Ver todas</a></div>
        <div class="list">${paL.map(c=>{const d=paDias(curK(c));return `<div class="row">${tchip(c.tipo)}<a class="main-t" href="#cliente-${c.id}" style="text-decoration:none;color:inherit"><div class="t">${esc(nombre(c))}</div><div class="s">PA pendiente desde ${fdate(curK(c).pa.pend)}</div></a><div class="r"><span class="pill ${d>P?'bad':''}">${d} d</span><button class="btn sm" data-act="paenv" data-id="${c.id}">PA enviada</button></div></div>`}).join('')}
        <a class="row" href="#contratos-venc"><div class="main-t"><div class="t">${vencL.length} ${vencL.length===1?'contrato vencido':'contratos vencidos'} sin renovar</div><div class="s">Reciben el aviso de cambio de dirección; si no renuevan, se inicia la PA</div></div><div class="r">${ico('back','style="transform:rotate(180deg)"')}</div></a></div></section>
    </div>
  </div>
  ${seguimientoCard()}
  <section class="card"><div class="hd"><h2>Movimientos recientes</h2><span class="sp"></span></div>
    <div class="list">${act.slice(0,6).map(({c,h})=>`<a class="row" href="#cliente-${c.id}">${tchip(c.tipo)}<div class="main-t"><div class="t">${esc(nombre(c))}</div><div class="s">${esc(stLabel(h.k))}</div></div><div class="r"><span class="s" style="color:var(--muted);font-size:12.5px">${fshort(h.f)}</span></div></a>`).join('')||'<div class="empty">Aquí aparecerán los últimos pasos registrados.</div>'}</div></section>
  </div>`;
};

V.tablero = (onlyLate) => {
  const set=S.boardSet; const f=S.boardFilter||(onlyLate?'late':'all');
  const order = set==='AB'?[...ORDER_B_OLD.slice(0,ORDER_B_OLD.indexOf('firma_ofi')),'firma_doc',...ORDER_B_OLD.slice(ORDER_B_OLD.indexOf('firma_ofi'))].filter(k=>!LOOPS.includes(k)):set==='C'?ORDER_C.filter(k=>!LOOPS.includes(k)):['baja'];
  let cs = S.clients.filter(c=> set==='AB'?(c.tipo==='A'||c.tipo==='B'):set==='C'?c.tipo==='C':c.tipo==='D');
  if(S.boardTipo && set==='AB') cs=cs.filter(c=>c.tipo===S.boardTipo);
  if(f==='late') cs=cs.filter(isLate); else if(f==='ofi') cs=cs.filter(c=>waitOf(c)==='ofi'); else if(f==='cli') cs=cs.filter(c=>waitOf(c)==='cli'||waitOf(c)==='sii');
  const colOf = c => colOfStage(c.stage);
  const cols = order.map(k=>{ const items=cs.filter(c=>colOf(c)===k).sort((a,b)=>daysIn(b)-daysIn(a)); const cap=k==='por_contactar'?6:30;
    return `<div class="col"><div class="ch"><span>${SHORT[k]}</span>${ST[k].w?`<span class="w">${ST[k].w==='ofi'?'· tú':ST[k].w==='sii'?'· SII':'· cliente'}</span>`:''}<span class="c">${items.length}</span></div>
      <div class="cards">${items.slice(0,cap).map(c=>`<div class="kc ${isLate(c)?'late':''}" data-go="cliente-${c.id}" style="cursor:pointer"><div class="t">${tchip(c.tipo)}<span>${esc(nombre(c))}</span></div><div class="m">${c.stage==='observ'?'<span class="pill warn">Con observaciones</span>':c.stage==='sii_rech'||c.stage==='rech_ab'?'<span class="pill bad">Rechazado por el SII</span>':''}${(c.peticiones||[]).some(x=>x.estado!=='cerrada')?'<span class="pill">Petición SII</span>':''}${daysPill(c)}${c.tipo==='D'&&c.baja?`<span class="pill">${esc(c.baja.t)}</span>`:''}</div>${!isFin(c)?`<button class="btn sm" data-act="quick" data-id="${c.id}" style="align-self:flex-start">${ico('check','style="width:14px;height:14px"')}Avanzar</button>`:''}</div>`).join('')}
      ${items.length>cap?`<a class="link" style="padding:4px 4px 2px;font-size:12.5px" href="${k==='baja'?'#clientes':'#cambio'}">+${items.length-cap} más en ${k==='baja'?'Clientes':'Cambio de dirección'}</a>`:''}</div></div>`; }).join('');
  const seg=(v,l)=>`<button class="chip" aria-pressed="${set===v}" data-board="${v}">${l}</button>`;
  const fl=(v,l)=>`<button class="chip" aria-pressed="${f===v}" data-bfilter="${v}">${l}</button>`;
  return top('Tablero de seguimiento','<a class="btn pri hide-sm" href="#nuevo">'+ico('plus')+'Nuevo cliente</a>') + `<div class="content">
    <div class="toolbar"><div class="chips">${seg('AB','Clientes nuevos')}${seg('C','Cambio de dirección')}${seg('D','Dados de baja')}</div></div>
    <div class="toolbar"><div class="chips"><span style="font-size:12.5px;color:var(--muted)">Estatus:</span>${fl('all','Todos')}${fl('late','Atrasados')}${fl('ofi','Te toca a ti')}${fl('cli','Esperando a otros')}</div>
    ${set==='AB'?`<span class="sp"></span><div class="chips"><span style="font-size:12.5px;color:var(--muted)">Tipo:</span><button class="chip" aria-pressed="${!S.boardTipo}" data-btipo="">Todos</button><button class="chip" aria-pressed="${S.boardTipo==='A'}" data-btipo="A">Con empresa</button><button class="chip" aria-pressed="${S.boardTipo==='B'}" data-btipo="B">Sin empresa</button></div>`:''}</div>
    <div class="board">${cols}</div>
    <p class="note">Cada columna es una etapa. La tarjeta con borde rojo lleva más de ${S.set.plazo} días corridos sin moverse. Las observaciones del cliente se muestran dentro de "Contrato enviado", porque el contrato vuelve a esa etapa al corregirse.</p>
  </div>`;
};

V.clientes = () => {
  const q=(S.q||'').toLowerCase().trim(); const t=S.ctipo||'';
  let cs=S.clients.filter(c=>!t||c.tipo===t);
  if(q){ const qk=rutKey(q); cs=cs.filter(c=>[c.razon,c.fantasia,c.contacto,c.rep,c.rut,c.repRut,c.email,c.obs||'',c.intermediario||'',c.tel||'',c.wa||''].join(' ').toLowerCase().includes(q) || (qk.length>=4 && (rutKey(c.rut).includes(qk)||rutKey(c.repRut).includes(qk)))); }
  if(S.csin) cs=cs.filter(sinContacto);
  if(S.cint) cs=cs.filter(c=>(c.intermediario||'')===S.cint);
  if(S.ccerr) cs=cs.filter(esCerrado);
  cs.sort((a,b)=>(S.ccerr?(alDia(a)-alDia(b)):0)||(a.origen===b.origen?0:a.origen==='nuevo'?-1:1)||nombre(a).localeCompare(nombre(b)));
  const nAlDia=S.ccerr?cs.filter(alDia).length:0;
  const ch=(v,l)=>`<button class="chip" aria-pressed="${t===v}" data-ctipo="${v}">${l}</button>`;
  return top('Clientes',`<button class="btn" data-act="export" data-what="clientes" aria-label="Exportar a Excel">${ico("dl")}<span class="hide-sm">Exportar a Excel</span></button><a class="btn pri" href="#nuevo">${ico('plus')}<span class="hide-sm">Nuevo cliente</span></a>`) + `<div class="content">
    <div class="toolbar"><div class="search" style="width:100%;max-width:420px">${ico('search')}<input id="q-clientes" type="search" placeholder="Buscar por nombre, empresa o RUT" value="${esc(S.q||'')}" aria-label="Buscar clientes"></div><span class="sp"></span>
      <div class="chips">${ch('','Todos')}${ch('A','Con empresa')}${ch('B','Sin empresa')}${ch('C','Cambio de dirección')}${ch('D','Dados de baja')}<button class="chip" aria-pressed="${!!S.csin}" data-csin="1">Sin contacto</button><button class="chip" aria-pressed="${!!S.ccerr}" data-ccerr="1">Cerrados y al día</button>${intermediarios().length?`<select class="inp" id="cint" aria-label="Filtrar por intermediario" style="width:auto;padding:4px 8px;font-size:12.5px"><option value="">Todos los intermediarios</option>${intermediarios().map(x=>`<option ${S.cint===x?'selected':''}>${esc(x)}</option>`).join('')}</select>`:''}</div></div>
    <section class="card"><div class="hd"><h2>${cs.length} ${cs.length===1?'cliente':'clientes'}${S.ccerr?' con el caso cerrado':''}</h2>${S.ccerr&&cs.length?`<span class="sub" style="display:inline">${nAlDia} al día${cs.length-nAlDia?' · '+(cs.length-nAlDia)+' con algo pendiente (arriba)':''}</span>`:''}</div>
    <div class="tblwrap"><table class="tbl cards"><thead><tr><th>Empresa y representante</th><th>RUT</th><th>Tipo</th><th>Etapa</th><th>En etapa</th><th>Contrato</th></tr></thead><tbody>
    ${cs.map(c=>`<tr class="click" data-go="cliente-${c.id}"><td><div class="t">${esc(nombre(c))}</div><div class="s">${c.rep?esc(c.rep):'Sin representante registrado'}${c.email?' · '+esc(c.email):''}${c.intermediario?' · vía '+esc(c.intermediario):''} ${contactoPill(c)}${giroPill(c)}${S.ccerr?' '+cerrPill(c):''}</div>${venceTxt(c)?`<div class="s show-sm" style="color:var(--${venceCls(c)==='ok'?'muted':venceCls(c)})">${venceTxt(c)}</div>`:''}</td>
      <td class="mono hide-sm">${c.rut?esc(c.rut):'<span class="s">sin RUT aún</span>'}</td><td class="hide-sm">${tchip(c.tipo)}</td><td>${stagePill(c)}</td><td class="hide-sm">${daysPill(c)||'<span class="s">—</span>'}</td>
      <td class="hide-sm">${curK(c)?kPill(curK(c))+` <span class="s">${fshort(vence(c))} ${parse(vence(c)).getFullYear()}</span>`+(venceTxt(c)?`<div class="s">${venceTxt(c)}</div>`:''):'<span class="s">Al facturar</span>'}</td></tr>`).join('')||`<tr><td colspan="6"><div class="empty">${S.clients.length?`No hay clientes que coincidan${q?' con "'+esc(q)+'"':''}.`:'Aún no hay clientes. <a class="link" href="#nuevo">Registra el primero</a>.'}</div></td></tr>`}
    </tbody></table></div></section></div>`;
};

function timeline(c){
  if(c.tipo==='D'){
    return `<ul class="tl">${c.hist.map((h,i)=>`<li class="done"><span class="dotc">${ico('check','style="width:12px;height:12px"')}</span><div><div class="lab">${h.k==='baja'?esc(c.baja?c.baja.t:'Baja'):esc(stLabel(h.k))}</div></div><div class="dt">${fdate(h.f)}</div></li>`).join('')}</ul>`;
  }
  const order=orderFor(c); const doneKeys=c.hist.map(h=>h.k); const curIdx=order.indexOf(c.stage);
  return `<ul class="tl">${order.map((k,idx)=>{
    if(LOOPS.includes(k) && !doneKeys.includes(k)) return '';
    const hs=c.hist.map((h,i)=>({h,i})).filter(x=>x.h.k===k); const hi=hs.length?hs[hs.length-1]:null;
    const isCur=k===c.stage; const done=!isCur && hi && (idx<curIdx || ST[c.stage].fin);
    const cls=isCur?(ST[k].fin?'done':'cur'):done?'done':LOOPS.includes(k)?'loop':'todo';
    const w=ST[k].w;
    return `<li class="${cls}"><span class="dotc">${cls==='done'?ico('check','style="width:12px;height:12px"'):''}</span>
      <div><div class="lab">${esc(stLabel(k))}${hs.length>1?` <span class="pill warn" style="font-size:11px">${hs.length} veces</span>`:''}</div>${w&&!done&&!ST[k].fin?`<div class="who">${WHO[w]}</div>`:''}${k==='clave'&&hi?'<div class="who">La clave no se guarda en el sistema</div>':''}</div>
      <div class="dt">${hi?(S.editDate===c.id+':'+hi.i?`<input type="date" class="inp" id="ed-${hi.i}" value="${hi.h.f}" data-edit-date="${c.id}:${hi.i}">`:`${fdate(hi.h.f)}<button title="Corregir fecha" aria-label="Corregir fecha" data-act="editdate" data-key="${c.id}:${hi.i}">${ico('edit','style="width:13px;height:13px"')}</button>`):''}</div></li>`; }).join('')}</ul>`;
}

V.cliente = (id) => {
  const c=byId(id); if(!c) return top('Cliente no encontrado','',true)+'<div class="content"><p>Este cliente no existe o fue eliminado.</p><a class="link" href="#clientes">Volver a clientes</a></div>';
  const acts=ACTIONS[c.stage]?ACTIONS[c.stage](c):[];
  const order=orderFor(c); const ci=order.indexOf(c.stage);
  const nextCard = isFin(c) ? `<section class="card"><div class="bd" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">${ico('check','style="color:var(--ok);width:22px;height:22px"')}<div style="flex:1;min-width:200px"><div style="font-weight:700">${c.tipo==='D'?esc(c.baja?c.baja.t:'Baja')+' · '+fdate(c.baja?c.baja.f:last(c).f):'Caso cerrado el '+fdate(last(c).f)}</div><div style="color:var(--muted);font-size:13px">${c.tipo==='D'?'Motivo: '+esc(c.baja?c.baja.m:''):c.stage==='facturado'&&c.factura?'Factura N° '+esc(c.factura.num)+' por '+clp(c.factura.monto)+'. Cuenta en el reporte de '+MESL[parse(c.factura.f).getMonth()].toLowerCase()+'.':'Cambio de dirección: mantiene la facturación que ya tenía, no se emite factura nueva.'}</div></div>${c.hist.length>1?`<button class="btn sm ghost" data-act="undo" data-id="${c.id}">Deshacer último paso</button>`:''}</div></section>`
   : `<section class="next"><div class="top2"><span class="lbl">Siguiente paso</span>${whoPill(c)}${daysPill(c)}<span style="flex:1"></span><span style="font-size:12.5px;color:var(--muted)">Etapa actual: <b style="color:var(--fg)">${esc(stLabel(c.stage))}</b></span></div>
     <div class="bd"><div class="acts">${acts.map((a,i)=>`<button class="btn ${a.sec?'':'pri'}" data-act="advance" data-id="${c.id}" data-i="${i}">${a.sec?'':ico('check')}${esc(a.l)}</button>`).join('')}</div>
     <div class="when"><label for="adv-date">Fecha del paso:</label><input type="date" class="inp" id="adv-date" value="${S.advDate||TODAY_ISO}" max="${TODAY_ISO}"><span>Se guarda sola; cámbiala si el paso ocurrió otro día.</span>${c.hist.length>1?'<span style="flex:1"></span><button class="btn sm ghost" data-act="undo" data-id="'+c.id+'">Deshacer último paso</button>':''}</div>
     ${c.tipo==='C'&&c.stage==='contactado'?'<div class="note">Si responde que no acepta o no renueva, el cliente queda <b>dado de baja</b> con la fecha y el motivo, y cuenta en el reporte mensual.</div>':''}
     ${c.stage==='datos_ok'||c.stage==='sol_datos'?(faltan(c).length?`<div class="lock">${ico('alert')}<span><b>Datos de contrato incompletos.</b> Faltan: ${esc(faltan(c).join(', '))}. <a class="link" href="#editar-${c.id}">Completar</a></span></div>`:'<div class="note"><b>Datos de contrato completos.</b> Ya puedes redactar el contrato.</div>'):''}
     ${c.stage==='sii_c'?`<div class="note">El SII tiene 3 días para aprobar o rechazar. Si pasan más de ${S.set.plazo} días sin respuesta, el caso aparece en <b>Atrasados</b>.</div>`:''}
     ${c.stage==='rech_ab'?'<div class="note">Revisa el motivo en "Rechazos del SII". Si el SII no validó la firma electrónica, pide una firma electrónica avanzada o ante notario y vuelve a enviar la documentación.</div>':''}
     ${c.stage==='sii_rech'?'<div class="note">Revisa el motivo del rechazo en la bitácora, corrige y vuelve a enviar la solicitud al SII.</div>':''}
     ${c.stage==='doc_env'?'<div class="note">El trámite ante el SII lo hace el cliente. Marca la aprobación cuando te avise; desde ahí aparecerá en <b>Pendientes de facturar</b>.</div>':''}
     </div></section>`;
  const dv=diasVence(c);
  const malas=[]; const chk=(v,l)=>{ if(v && !okDate(v)) malas.push(l); };
  c.hist.forEach(h=>chk(h.f,'etapa "'+stLabel(h.k)+'"')); c.contratos.forEach((k,i)=>{ chk(k.inicio,'inicio del contrato '+(i+1)); k.renov.forEach((r,j)=>{ chk(r.f,'renovación '+(j+1)+' del contrato '+(i+1)); chk(r.venc,'vencimiento de la renovación '+(j+1)); }); if(k.pa){ chk(k.pa.pend,'PA pendiente'); chk(k.pa.env,'PA enviada'); } });
  chk(c.transf&&c.transf.f,'transferencia'); chk(c.clienteDesde,'cliente desde'); chk(c.factura&&c.factura.f,'factura'); chk(c.baja&&c.baja.f,'baja');
  const enl=safeUrl(c.enlace);
  return top(esc(nombre(c)),`${waBtn(waOf(c),'',true)}<button class="btn" data-x="msg" data-id="${c.id}" aria-label="Escribir mensaje">${ico('forum')}<span class="hide-sm">Mensaje</span></button><a class="btn" href="#editar-${c.id}">${ico('edit')}<span class="hide-sm">Editar datos</span></a>`,true) + `<div class="content">
  <div class="fhead"><div style="flex:1;min-width:0"><div class="meta">${tchip(c.tipo)}<span>${TIPO[c.tipo]}</span>${c.origen==='existente'?'<span class="pill">Cliente existente</span>':'<span class="pill acc">Cliente nuevo</span>'}</div>
    <h2 class="nm" style="margin-top:6px">${esc(nombre(c))}</h2><div class="meta"><span class="mono">${c.rut?'RUT '+esc(c.rut):c.tipo==='B'?'RUT pendiente (empresa por constituir)':'Sin RUT registrado'}</span>${c.fantasia?'<span>· '+esc(c.fantasia)+'</span>':''}${c.clienteDesde?`<span class="pill acc">${ico('cal','style="width:12px;height:12px"')}Cliente desde ${fdate(c.clienteDesde)}${antig(c.clienteDesde)?' · '+antig(c.clienteDesde):''}</span>`:''}</div></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${contactoPill(c)}${giroPill(c)}${c.intermediario?`<span class="pill">${ico('badge','style="width:12px;height:12px"')}Vía ${esc(c.intermediario)}</span>`:''}${pagosSinFactura(c).length?'<span class="pill warn">Pago sin factura</span>':''}${curK(c)&&cStat(c)!=='vig'?kPill(curK(c)):''}${porVencer(c)?`<span class="pill warn">${ico('cal','style="width:12px;height:12px"')}Vence en ${dv} días</span>`:''}</div></div>
  ${malas.length?`<div class="lock" style="background:var(--bad-soft);color:var(--bad)">${ico('alert')}<span><b>Hay ${malas.length===1?'una fecha mal escrita':malas.length+' fechas mal escritas'}</b> (año con más de 4 dígitos): ${esc(malas.join(', '))}. Para un contrato: quítalo con el basurero y agrégalo de nuevo con "Agregar contrato". Para una etapa: usa el lápiz junto a su fecha. Para "cliente desde" o la transferencia: "Editar datos".</span></div>`:''}
  <div class="ficha">
    <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
      ${nextCard}
      <section class="card"><div class="hd"><h2>Observaciones</h2><span class="sub">lo que conviene recordar de este cliente</span><span class="sp"></span>${S.obsEdit===c.id?'':`<button class="btn sm" data-act="obsedit" data-id="${c.id}">${ico('edit','style="width:14px;height:14px"')}${c.obs?'Editar':'Agregar'}</button>`}</div>
        <div class="bd">${S.obsEdit===c.id?`<div style="display:flex;flex-direction:column;gap:8px"><textarea class="inp" id="obs-edit" aria-label="Observaciones" style="min-height:96px" placeholder="Ej.: Prefiere que lo contacten por WhatsApp. Paga siempre a fin de mes. El contador es quien firma.">${esc(c.obs||'')}</textarea><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn sm" data-act="obscancel" data-id="${c.id}">Cancelar</button><button class="btn sm pri" data-act="obssave" data-id="${c.id}">Guardar</button></div></div>`
          :c.obs?`<div style="white-space:pre-wrap;font-size:14px;line-height:1.5">${esc(c.obs)}</div>${c.obsF?`<div style="font-size:12px;color:var(--faint);margin-top:6px">Actualizado el ${fdate(c.obsF)}</div>`:''}`:`<div style="color:var(--muted);font-size:13px">Sin observaciones. A diferencia de la bitácora, aquí va un texto fijo que siempre se ve al abrir la ficha.</div>`}</div></section>
      <section class="card"><div class="hd"><h2>Etapas</h2><span class="sub">${c.tipo==='D'?'Historial':'Paso '+(Math.max(order.filter(k=>!LOOPS.includes(k)).indexOf(colOfStage(c.stage)),0)+1)+' de '+order.filter(k=>!LOOPS.includes(k)).length}</span><span class="sp"></span>${c.tipo!=='D'?`<label for="setst" style="font-size:12.5px;color:var(--muted)" class="hide-sm">Cambiar etapa</label><select class="inp" id="setst" aria-label="Cambiar etapa" data-setstage="${c.id}" style="width:auto;padding:4px 8px;font-size:12.5px"><option value="">${'Cambiar etapa…'}</option>${order.filter(k=>k!==c.stage).map(k=>`<option value="${k}">${esc(SHORT[k])}</option>`).join('')}</select>`:''}</div>
        ${c.tipo!=='D'?`<div class="steps-h" style="padding-top:12px">${order.filter(k=>!LOOPS.includes(k)).map(k=>{const j=order.indexOf(k);const cj=order.indexOf(c.stage);return `<span class="${j<cj||ST[c.stage].fin?'d':j===cj?'c':''}"></span>`}).join('')}</div>`:''}
        ${timeline(c)}</section>
      ${rechazosCard(c)}
      <section class="card"><div class="hd"><h2>Bitácora</h2><span class="sub">notas con fecha, para no buscar en el correo</span></div><div class="bd" style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap"><textarea class="inp" id="note-new" aria-label="Nueva nota" placeholder="Ej.: Le reenvié el contrato; pidió cambiar la cláusula 3" style="flex:1;min-width:200px;min-height:44px"></textarea><button class="btn pri" data-act="note" data-id="${c.id}">Agregar nota</button></div>
        <div class="log">${c.notas.map((n,i)=>({n,i})).reverse().map(({n,i})=>`<div class="it"><span class="when">${fdate(n.f)}<button class="nodel" title="Borrar nota" aria-label="Borrar nota" data-act="delnote" data-id="${c.id}" data-i="${i}">${ico('x','style="width:14px;height:14px"')}</button></span><span style="white-space:pre-wrap">${esc(n.t)}</span></div>`).join('')||'<div class="empty" style="padding:8px">Aún no hay notas.</div>'}</div></div></section>
    </div>
    <div style="display:flex;flex-direction:column;gap:20px;min-width:0">
      <section class="card"><div class="hd"><h2>Datos para el contrato</h2><span class="sp"></span><a class="link" href="#editar-${c.id}">Editar</a></div><div class="bd" style="display:flex;flex-direction:column;gap:12px">
        <div>${datosPill(c)}${faltan(c).length?`<div style="font-size:12px;color:var(--muted);margin-top:4px">Faltan: ${esc(faltan(c).join(', '))}</div>`:''}</div>
        <dl class="kv" style="margin:0"><dt style="grid-column:1/-1;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--faint)">Empresa</dt>
        <dt>Razón social</dt><dd>${esc(nombre(c))}</dd><dt>RUT</dt><dd class="mono">${c.rut?esc(c.rut):'—'}</dd><dt>Actividad económica</dt><dd>${c.giro?esc(c.giro):'—'}${giroRiesgo(c.giro).length?`<div style="color:var(--warn);font-size:12.5px;margin-top:2px">${ico('alert','style="width:13px;height:13px;vertical-align:-2px"')} Giro a revisar: ${esc(giroRiesgo(c.giro).join(', '))}</div>`:''}</dd><dt>Patente</dt><dd>${c.patente==='Sí'?'Tiene patente':c.patente==='No'?'No tiene patente':'Sin indicar'}</dd>
        <dt style="grid-column:1/-1;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--faint);padding-top:6px">Representante legal</dt>
        <dt>Nombre</dt><dd>${c.rep?esc(c.rep):'—'}</dd><dt>RUT</dt><dd class="mono">${c.repRut?esc(c.repRut):'—'}</dd><dt>Dirección</dt><dd>${c.repDir?esc(c.repDir)+(c.repComuna?', '+esc(c.repComuna):''):'—'}</dd><dt>Estado civil</dt><dd>${c.repEC?esc(c.repEC):'—'}</dd><dt>Oficio u ocupación</dt><dd>${c.repOficio?esc(c.repOficio):'—'}</dd>
        <dt style="grid-column:1/-1;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--faint);padding-top:6px">Contacto</dt>
        <dt>Teléfono</dt><dd class="num">${c.tel?`<a class="link" href="tel:${esc(c.tel.replace(/[^\d+]/g,''))}">${esc(c.tel)}</a>`:'—'}</dd><dt>WhatsApp</dt><dd class="num">${waOf(c)?`<a class="link" href="${waLink(waOf(c))}" target="_blank" rel="noopener">${esc(c.wa||c.tel)}</a>${c.wa?'':' <span style="color:var(--faint);font-size:12px">(teléfono)</span>'}`:'—'}</dd><dt>Correo</dt><dd>${c.email?`<a class="link" href="mailto:${esc(c.email)}">${esc(c.email)}</a>`:'—'}</dd>${c.intermediario?`<dt>Contador o intermediario</dt><dd>${esc(c.intermediario)}</dd>`:''}${c.contacto?`<dt>Persona de contacto</dt><dd>${esc(c.contacto)}</dd>`:''}${c.dirAnt?`<dt>Dirección anterior</dt><dd>${esc(c.dirAnt)}</dd>`:''}</dl>
        ${sinContacto(c)?`<div class="lock">${ico('alert')}<span><b>Sin contacto.</b> No hay correo ni teléfono, así que no se le puede avisar del cambio a ${esc(S.set.nuevaDir)}. <a class="link" href="#editar-${c.id}">Agregar</a></span></div>`:''}</div></section>
      <section class="card"><div class="hd"><h2>Contratos</h2><span class="sub">${c.contratos.length||'sin'} ${c.contratos.length===1?'contrato':'contratos'}</span><span class="sp"></span><button class="btn sm" data-act="addk" data-id="${c.id}">${ico('plus','style="width:14px;height:14px"')}Agregar contrato</button></div>
        ${c.contratos.length?c.contratos.map((k,ki)=>({k,ki})).reverse().map(({k,ki})=>{const s=kStat(k);return `<div class="bd" style="border-top:1px solid var(--line);display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>Contrato ${ki+1} · ${esc(k.periodo)}</b>${kPill(k)}<span style="flex:1"></span>${s==='vig'||s==='porv'||s==='venc'||s==='pa'?`<button class="btn sm" data-act="renovar" data-id="${c.id}" data-k="${ki}">Renovar</button>`:''}<button class="btn sm ghost" title="Quitar contrato" aria-label="Quitar contrato" data-act="delk" data-id="${c.id}" data-k="${ki}">${ico('trash','style="width:16px;height:16px"')}</button></div>
          <ul class="tl" style="padding:0">
            <li class="done"><span class="dotc">${ico('check','style="width:12px;height:12px"')}</span><div><div class="lab">Inicio${k.folio?' · factura N° '+esc(k.folio):''}</div><div class="who">Vencimiento original ${fdate(kVencOrig(k))}</div></div><div class="dt">${fdate(k.inicio)}</div></li>
            ${k.renov.map((r,ri)=>`<li class="done"><span class="dotc">${ico('check','style="width:12px;height:12px"')}</span><div><div class="lab">Renovación ${ri+1}${r.folio?' · factura N° '+esc(r.folio):''}</div><div class="who">Nuevo vencimiento ${fdate(r.venc)}</div></div><div class="dt">${fdate(r.f)}</div></li>`).join('')}
            ${s==='venc'||s==='pa'||s==='susp'?`<li class="done"><span class="dotc" style="background:var(--bad);border-color:var(--bad)">${ico('alert','style="width:12px;height:12px"')}</span><div><div class="lab">Vencido sin renovar</div></div><div class="dt">${fdate(kVenc(k))}</div></li>`:`<li class="todo"><span class="dotc"></span><div><div class="lab">Vence</div><div class="who">${diffDays(TODAY_ISO,kVenc(k))} días</div></div><div class="dt">${fdate(kVenc(k))}</div></li>`}
            ${k.pa&&k.pa.pend?`<li class="${k.pa.env?'done':'cur'}"><span class="dotc">${k.pa.env?ico('check','style="width:12px;height:12px"'):''}</span><div><div class="lab">Petición Administrativa pendiente</div>${!k.pa.env?`<div class="who">${paDias(k)} días${paDias(k)>S.set.plazo?' · atrasada':''}</div>`:''}</div><div class="dt">${fdate(k.pa.pend)}</div></li>`:''}
            ${k.pa&&k.pa.env?`<li class="done"><span class="dotc">${ico('check','style="width:12px;height:12px"')}</span><div><div class="lab">PA enviada al SII · suspendido</div></div><div class="dt">${fdate(k.pa.env)}</div></li>`:''}
          </ul>
          ${s==='venc'&&ki===c.contratos.length-1?`<div class="acts" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm danger" data-act="papend" data-id="${c.id}">No renueva: iniciar Petición Administrativa</button></div>`:''}
          ${s==='pa'&&ki===c.contratos.length-1?`<div class="acts" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm pri" data-act="paenv" data-id="${c.id}">Envié la PA al SII</button></div>`:''}
        </div>`}).join(''):`<div class="bd" style="color:var(--muted);font-size:13px">${c.tipo==='A'||c.tipo==='B'?'El contrato se crea al registrar la factura: esa fecha es su inicio y desde ahí se calcula el vencimiento.':'Agrega el contrato actual para calcular su vencimiento.'}</div>`}</section>
      ${c.tipo!=='D'||pagosOf(c).length?(()=>{ const ps=pagosOf(c); const tot=ps.reduce((a,x)=>a+(x.monto||0),0); const k=curK(c); return `<section class="card"><div class="hd"><h2>Historial de pagos</h2><span class="sub">${ps.length?ps.length+' '+(ps.length===1?'pago':'pagos')+' · '+clp(tot):'sin pagos'}</span></div>
        ${ps.length?`<div class="list">${ps.map(x=>`<div class="row"><div class="main-t"><div class="t">${esc(x.concepto)}</div><div class="s">${fdate(x.f)}${x.folio?' · factura N° '+esc(x.folio):''}${x.nota?' · '+esc(x.nota):''}</div></div><div class="r"><span class="num">${x.monto===null?'—':clp(x.monto)}</span>${x.i!==undefined?`<button class="btn sm ghost" data-act="delpago" data-id="${c.id}" data-i="${x.i}" aria-label="Eliminar pago">${ico('trash','style="width:14px;height:14px"')}</button>`:''}</div></div>`).join('')}</div>`:`<div class="bd" style="color:var(--muted);font-size:13px">Aún no hay pagos registrados.</div>`}
        <div class="bd" style="display:flex;gap:8px;flex-wrap:wrap;border-top:1px solid var(--line)">${k?`<button class="btn sm pri" data-act="renovar" data-id="${c.id}" data-k="${c.contratos.length-1}">Registrar pago de renovación</button>`:''}<button class="btn sm" data-act="pago" data-id="${c.id}">${ico('plus','style="width:14px;height:14px"')}Registrar otro pago</button></div>
        ${k?'':`<div class="bd" style="padding-top:0;color:var(--muted);font-size:12.5px">Para registrar una renovación, primero el cliente debe tener un contrato con fecha de inicio.</div>`}</section>`; })():''}
      <section class="card"><div class="hd"><h2>Plan y pago</h2></div><div class="bd"><dl class="kv" style="margin:0">
        ${c.clienteDesde||c.origen==='existente'?`<dt>Contrato inicial</dt><dd>${c.clienteDesde?fdate(c.clienteDesde)+(antig(c.clienteDesde)?' <span style="color:var(--muted)">('+antig(c.clienteDesde)+')</span>':''):`<a class="link" href="#editar-${c.id}">Agregar fecha del contrato original</a>`}</dd>`:''}${c.tipo==='C'||c.tipo==='D'?`<dt>Aceptó el cambio</dt><dd>${fAcepta(c)?fdate(fAcepta(c)):'—'}</dd>`:''}<dt>Inicio del contrato</dt><dd>${curK(c)?fdate(curK(c).inicio):'—'}</dd><dt>Anexos</dt><dd>${anexosList(c).length?anexosList(c).map(x=>'Anexo '+x.n+': '+fdate(x.f)).join('<br>'):'—'}</dd><dt>Plan</dt><dd>${esc(c.plan||'Oficina virtual '+String(c.periodo).toLowerCase())}</dd><dt>Monto</dt><dd class="num">${clp(c.monto)}</dd><dt>Duración</dt><dd>${esc(c.periodo)}</dd>${c.tipo!=='D'?`<dt>Vencimiento</dt><dd>${curK(c)?`${fdate(vence(c))} · <span class="pill ${venceCls(c)}">${venceTxt(c)}</span>`:'<span style="color:var(--muted)">Sin contrato registrado aún</span>'}</dd>`:''}
        ${c.transf&&(c.transf.f||c.transf.ref)?`<dt>Transferencia</dt><dd>${fdate(c.transf.f)}${c.transf.ref?' · <span class="mono">'+esc(c.transf.ref)+'</span>':''}</dd>`:''}
        <dt>Factura</dt><dd>${c.factura?'N° '+esc(c.factura.num)+' · '+fdate(c.factura.f):c.tipo==='C'?'Sigue la facturación existente':c.tipo==='D'?'—':(isOld(c)?'Se emite cuando el SII apruebe':'Se emite al firmar y enviar la documentación')}</dd>
        <dt>Contrato firmado</dt><dd>${c.enlace&&!enl?`<span style="overflow-wrap:anywhere">${esc(c.enlace)}</span>`:enl?`<a class="link" href="${esc(enl)}" target="_blank" rel="noopener">${ico('link','style="width:14px;height:14px;vertical-align:-2px"')} Abrir carpeta</a>`:`<a class="link" href="#editar-${c.id}">Agregar enlace a la carpeta</a>`}</dd></dl></div></section>
      ${peticionesCard(c)}
      ${correoCard(c)}
      ${claveCard(c)}
      ${c.origen==='existente'&&c.tipo==='C'&&!isFin(c)?`<section class="card"><div class="bd" style="display:flex;flex-direction:column;gap:8px"><b>¿El cliente no continúa?</b><span style="color:var(--muted);font-size:13px">Registra la baja para dejarlo como dado de baja.</span><div class="acts" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm danger" data-act="baja" data-id="${c.id}" data-bt="No acepta el cambio">No acepta el cambio</button><button class="btn sm danger" data-act="baja" data-id="${c.id}" data-bt="No renueva">No renueva</button></div></div></section>`:''}
      ${c.updatedAt?`<p style="font-size:12px;color:var(--faint);margin:0">Última modificación: ${new Date(c.updatedAt).toLocaleString('es-CL',{dateStyle:'medium',timeStyle:'short'})}${c.updatedBy?' · '+esc(c.updatedBy):''}</p>`:''}
    </div>
  </div></div>`;
};

function clientForm(c){
  const n=!c; const per0='Anual';
  c=c||Object.assign({tipo:S.newTipo||'A',razon:'',fantasia:'',giro:'',rut:'',rep:'',repRut:'',repDir:'',repComuna:'',repEC:'',repOficio:'',contacto:'',email:'',tel:'',dirAnt:'',plan:'',monto:montoDe(per0),periodo:per0,transf:{f:TODAY_ISO,ref:''},enlace:'',obs:''},S.prefill?S.prefill.data:{});
  const t0=c.tipo; const t=(!n&&S.editTipo&&S.editTipo.id===c.id)?S.editTipo.t:c.tipo; const lockT=!n&&(t0==='D'); const tc=(v)=>`<button type="button" class="card" data-ntipo="${v}" style="text-align:left;padding:12px;display:flex;gap:10px;align-items:flex-start;${t===v?'border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)':''}" aria-pressed="${t===v}" ${lockT||(!n&&v==='D'&&t0!=='D')?'disabled':''}>${tchip(v)}<span><b style="display:block">${TIPO[v]}</b><span style="color:var(--muted);font-size:12.5px">${{A:'Ya tiene empresa y otra dirección; se pasa a OfiAmérica.',B:'Paga para formalizar su empresa con nuestra dirección desde el día 1.',C:'Ya es cliente y acepta la nueva dirección.',D:'No acepta el cambio o no renueva.'}[v]}</span></span></button>`;
  const f=(id,l,val,req,o={})=>`<div class="field ${o.full?'full':''}"><label for="f-${id}">${l}${req?' <span class="req">*</span>':''}</label>${o.sel?`<select class="inp" id="f-${id}">${o.sel.map(x=>`<option ${x===val?'selected':''}>${x}</option>`).join('')}</select>`:`<input class="inp ${o.mono?'mono':''}" id="f-${id}" type="${o.type||'text'}" value="${esc(val)}" ${o.ph?`placeholder="${o.ph}"`:''} ${o.im?`inputmode="${o.im}"`:''} ${o.ac?`autocomplete="${o.ac}"`:'autocomplete="off"'} ${o.opt?'data-opt="1"':''}>`}${o.hint||o.opt?`<span class="hint">${o.hint||''}${o.opt?` <button type="button" class="link" data-act="cleardate" data-for="f-${id}" style="background:none;border:0;padding:0;font:inherit;cursor:pointer">Dejar vacía</button>`:''}</span>`:''}</div>`;
  return top(n?'Nuevo cliente':'Editar datos','',true)+`<div class="content" style="max-width:860px">
  <form id="cform" data-id="${n?'':c.id}" style="display:flex;flex-direction:column;gap:20px" novalidate>
    <section class="card"><div class="hd"><h2>Tipo de cliente</h2><span class="sub">define las etapas que seguirá</span></div><div class="bd"><div class="g2" style="gap:10px">${tc('A')}${tc('B')}${tc('C')}${n?'':tc('D')}</div>
      ${n?`<p class="note" style="margin:10px 0 0">Usa C para un cliente que ya tienes: queda "Por contactar" en Cambio de dirección a ${esc(S.set.nuevaDir)}. Si después no acepta o no renueva, se da de baja desde su ficha.</p>`:(lockT?'<p class="note" style="margin:10px 0 0">Está dado de baja. Para volver atrás usa "Deshacer último paso" en la ficha.</p>':`<p class="note" style="margin:10px 0 0">Puedes cambiar el tipo si lo registraste mal (con empresa, sin empresa o cambio de dirección). Para darlo de baja usa "No acepta" o "No renueva" en la ficha.${t!==t0?' <b>Al guardar, el cliente pasa a "'+TIPO[t]+'" en la etapa que elijas abajo.</b>':''}</p>`)}</div></section>
    ${n?'':`<div>${datosPill(c)}</div>`}
    <section class="card"><div class="hd"><h2>Empresa</h2></div><div class="bd fgrid">
      ${f('razon','Razón social',c.razon,true,{ph:t==='B'?'Si aún no existe: "Por constituir · nombre"':''})}${f('rut','RUT de la empresa',c.rut,false,{mono:true,ph:'76.123.456-7',hint:t==='B'?'Queda vacío hasta que la empresa exista.':'Se valida el dígito verificador.'})}
      ${f('giro','Actividad económica (giro)',c.giro,false,{hint:'<span id="giro-warn">'+giroWarn(c.giro)+'</span>'})}${f('fantasia','Nombre de fantasía',c.fantasia,false)}${f('patente','¿Tiene patente?',c.patente||'Sin indicar',false,{sel:['Sin indicar','Sí','No']})}
      ${t==='A'||t==='C'||c.dirAnt?f('dir','Dirección anterior',c.dirAnt,false,{full:true}):''}</div></section>
    <section class="card"><div class="hd"><h2>Representante legal</h2></div><div class="bd fgrid">
      ${f('rep','Nombre',c.rep,true)}${f('reprut','RUT',c.repRut,true,{mono:true,ph:'12.345.678-9'})}
      ${f('repdir','Dirección',c.repDir,false)}${f('repcom','Comuna',c.repComuna,false)}
      ${f('repec','Estado civil',c.repEC,false,{sel:['','Soltero(a)','Casado(a)','Divorciado(a)','Viudo(a)','Conviviente civil']})}${f('repof','Oficio u ocupación',c.repOficio,false)}</div></section>
    <section class="card"><div class="hd"><h2>Contacto</h2></div><div class="bd fgrid">
      ${f('tel','Teléfono',c.tel,false,{type:'tel',ph:'+56 9 ...',ac:'off'})}${f('wa','WhatsApp',c.wa||'',false,{type:'tel',ph:'+56 9 ... (si es distinto al teléfono)',ac:'off',hint:'Si lo dejas vacío, se usa el teléfono para abrir el chat.'})}${f('email','Correo',c.email,false,{type:'email',im:'email',hint:'Sin correo ni teléfono, el cliente queda marcado como "sin contacto".'})}
      ${f('contacto','Persona de contacto (si no es el representante)',c.contacto,false)}<div class="field"><label for="f-interm">Contador o intermediario</label><input class="inp" id="f-interm" list="interm-list" value="${esc(c.intermediario||'')}" autocomplete="off" placeholder="Ej.: Pamela Soto, LESMAR"><datalist id="interm-list">${intermediarios().map(x=>`<option value="${esc(x)}">`).join('')}</datalist><span class="hint">Quien gestiona este cliente, si maneja varios.</span></div></div></section>
    <section class="card"><div class="hd"><h2>Contrato y pago</h2></div><div class="bd fgrid">
      ${f('periodo','Duración del plan',c.periodo,false,{sel:['Anual','Semestral','Trimestral'],hint:'El vencimiento se calcula solo.'})}${f('monto','Monto (CLP)',c.monto||'',false,{type:'number',im:'numeric',hint:'Se completa con el valor del plan en Ajustes.'})}
    </div></section>
    <section class="card"><div class="hd"><h2>Fechas del contrato</h2><span class="sub">todas opcionales; puedes completarlas después</span></div><div class="bd fgrid">
      ${f('tf','Fecha de la transferencia',(n&&t==='C')?'':(c.transf?c.transf.f:''),false,{type:'date',opt:t==='C'||t==='D'})}${f('tr','Referencia de la transferencia',c.transf?c.transf.ref:'',false,{mono:true,ph:'TEF 000000'})}
      ${f('kini','Fecha de inicio del contrato',curK0(c)?curK0(c).inicio:'',false,{type:'date',opt:true,hint:'Con esto se calcula el vencimiento y los días que faltan.'+(t==='A'||t==='B'?' Si la dejas vacía, el contrato parte con la fecha de la factura.':'')})}
      ${t==='C'||t==='D'?f('facepta','Fecha de aceptación del cambio de domicilio',fAcepta(c),false,{type:'date',opt:true}):''}
      ${t==='C'||t==='D'||c.origen==='existente'||c.clienteDesde?f('desde','Fecha del contrato inicial (cliente desde)',c.clienteDesde||'',false,{type:'date',opt:true,hint:'Inicio de la relación con OfiAmérica, aunque hoy tenga un contrato nuevo.'}):''}
      ${anexosOf(c).map((v,i)=>f('fanexo'+(i+1),'Fecha del anexo '+(i+1),v,false,{type:'date',opt:true,hint:i===0?'Hasta 4 anexos (renovaciones del contrato). Al registrar un pago de renovación se completa el siguiente.':''})).join('')}
      ${f('enlace','Enlace a la carpeta del contrato firmado',c.enlace||'',false,{full:true,type:'text',im:'url',ph:'https://www.dropbox.com/...',hint:'Opcional. Pega el enlace de Dropbox o Drive, o escribe la ubicación de la carpeta.'})}</div></section>
    ${n||t!==t0?`<section class="card"${!n?' style="border-color:var(--accent)"':''}><div class="hd"><h2>${n?'¿En qué etapa está?':'¿En qué etapa queda como "'+TIPO[t]+'"?'}</h2><span class="sub">${n?'para casos que ya venían avanzados':'los pasos anteriores quedan marcados como hechos'}</span></div><div class="bd fgrid">
      <div class="field"><label for="f-etapa">Etapa actual</label><select class="inp" id="f-etapa">${startStages(t).map((k,i)=>`<option value="${k}" ${i===0?'selected':''}>${esc(stLabel(k))}</option>`).join('')}</select><span class="hint">${t==='C'?'Si ya aceptó o ya firmó, elige esa etapa: los pasos anteriores quedan marcados como hechos.':'Déjalo en la primera etapa si el caso recién empieza.'}</span></div>
      ${f('etapaf','Desde qué fecha está en esa etapa',TODAY_ISO,false,{type:'date'})}</div></section>`:''}
    <section class="card"><div class="hd"><h2>Observaciones</h2><span class="sub">opcional</span></div><div class="bd"><div class="field"><label for="f-obs">Observaciones del cliente</label><textarea class="inp" id="f-obs" style="min-height:80px" placeholder="Ej.: Prefiere que lo contacten por WhatsApp.">${esc(c.obs||'')}</textarea><span class="hint">Texto fijo que se ve en la ficha. Los avances con fecha van en la bitácora.</span></div></div></section>
    <div class="note">Solo la razón social y el representante legal son obligatorios para registrar. El resto son los datos que pides por correo para redactar el contrato: la ficha muestra <b>"Datos de contrato completos"</b> cuando están todos.</div>
    <div id="ferr"></div>
    <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">${n?'':`<button type="button" class="btn danger" data-act="delclient" data-id="${c.id}" style="margin-right:auto">${ico('trash')}Eliminar cliente</button>`}<a class="btn" href="${n?'#clientes':'#cliente-'+c.id}">Cancelar</a><button class="btn pri" type="submit">${n?'Registrar cliente':'Guardar cambios'}</button></div>
  </form></div>`;
}
V.nuevo = () => clientForm(null);
V.editar = id => byId(id) ? clientForm(byId(id)) : V.cliente(id);

V.facturacion = () => {
  const sf=sinFacturar(); const fs=S.clients.filter(c=>c.factura).sort((a,b)=>b.factura.f.localeCompare(a.factura.f));
  return top('Facturación') + `<div class="content">
  <section class="card"><div class="hd">${ico('alert','style="color:var(--warn)"')}<h2>Pendientes de facturar</h2><span class="sub">clientes nuevos con la documentación enviada</span></div>
    <div class="list">${sf.map(c=>`<div class="row">${tchip(c.tipo)}<a class="main-t" href="#cliente-${c.id}" style="text-decoration:none;color:inherit"><div class="t">${esc(nombre(c))}</div><div class="s">${listoDesde(c)} · hace ${daysIn(c)} d · ${esc(c.plan||c.periodo)}</div></a><div class="r"><span class="num hide-sm">${clp(c.monto)}</span><button class="btn sm pri" data-act="factura" data-id="${c.id}">Registrar factura</button></div></div>`).join('')||'<div class="empty">No hay casos pendientes de facturar.</div>'}</div></section>
  ${pagosSFCard()}
  <section class="card"><div class="hd"><h2>Facturas registradas</h2><span class="sp"></span><button class="btn sm" data-act="export" data-what="facturas">${ico('dl')}Exportar</button></div>
    <div class="tblwrap"><table class="tbl cards"><thead><tr><th>Cliente</th><th>N°</th><th>Fecha</th><th style="text-align:right">Monto</th></tr></thead><tbody>
    ${fs.map(c=>`<tr class="click" data-go="cliente-${c.id}"><td><div class="t">${esc(nombre(c))}</div><div class="s">${TIPO[c.tipo]}</div></td><td class="mono">${esc(c.factura.num)}</td><td class="hide-sm">${fdate(c.factura.f)}</td><td class="num" style="text-align:right">${clp(c.factura.monto)}</td></tr>`).join('')||'<tr><td colspan="4"><div class="empty">Aún no hay facturas registradas.</div></td></tr>'}</tbody></table></div></section>
  <p class="note">Los clientes que se cambian de dirección mantienen la facturación que ya tenían y no aparecen aquí.</p></div>`;
};

V.contratos = () => {
  const all=S.clients.filter(c=>curK(c)); const cnt={vig:0,porv:0,venc:0,pa:0,susp:0}; all.forEach(c=>cnt[cStat(c)]++);
  const f=S.kfilter||''; let cs=all.filter(c=>!f||cStat(c)===f);
  const rank={pa:0,porv:1,venc:2,vig:3,susp:4};
  cs.sort((a,b)=>rank[cStat(a)]-rank[cStat(b)]||(cStat(a)==='venc'?diasVence(b)-diasVence(a):diasVence(a)-diasVence(b)));
  const ch=(v,l,n)=>`<button class="chip" aria-pressed="${f===v}" data-kfilter="${v}">${l}${n!=null?' · '+n:''}</button>`;
  const shown=cs.slice(0,S.kmore?9999:60);
  return top('Contratos') + `<div class="content">
  <div class="kpis">${['vig','porv','venc','pa','susp'].map(s=>`<button class="kpi" style="text-align:left;cursor:pointer;${f===s?'border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)':''}" data-kfilter="${f===s?'':s}"><span class="l">${KST[s][0]}</span><span class="v" style="color:${s==='vig'?'var(--ok)':s==='porv'?'var(--warn)':s==='susp'?'var(--muted)':'var(--bad)'}">${cnt[s]}</span><span class="n">${{vig:'activo, vence en más de '+S.set.anticipo+' días',porv:'vence en '+S.set.anticipo+' días o menos',venc:'sin renovar ni PA',pa:'falta enviar la PA al SII',susp:'PA enviada al SII'}[s]}</span></button>`).join('')}</div>
  <div class="toolbar"><div class="chips">${ch('','Todos',all.length)}${['porv','venc','pa','susp','vig'].map(s=>ch(s,KST[s][0],cnt[s])).join('')}</div></div>
  <section class="card"><div class="tblwrap"><table class="tbl cards"><thead><tr><th>Cliente</th><th>Plan</th><th>Inicio</th><th>Renov.</th><th>Vence</th><th>Estado</th><th></th></tr></thead><tbody>
  ${shown.map(c=>{const k=curK(c), s=kStat(k), d=diasVence(c);return `<tr class="click" data-go="cliente-${c.id}"><td><div class="t">${esc(nombre(c))}</div><div class="s">${c.contratos.length>1?c.contratos.length+' contratos · ':''}${c.rep?esc(c.rep):'sin representante'}</div></td><td class="hide-sm">${esc(k.periodo)}</td><td class="hide-sm">${fdate(k.inicio)}</td><td class="hide-sm num">${k.renov.length}</td><td class="hide-sm">${fdate(kVenc(k))}</td>
    <td>${kPill(k)} <span class="s">${s==='pa'?paDias(k)+' d':s==='susp'?'':d<0?'hace '+(-d)+' d':'en '+d+' d'}</span></td>
    <td style="grid-column:1/-1"><div class="chips">${s==='porv'||s==='venc'||s==='pa'?`<button class="btn sm" data-act="renovar" data-id="${c.id}" data-k="${c.contratos.length-1}">Renovar</button>`:''}${s==='venc'?`<button class="btn sm danger" data-act="papend" data-id="${c.id}">Iniciar PA</button>`:''}${s==='pa'?`<button class="btn sm pri" data-act="paenv" data-id="${c.id}">PA enviada</button>`:''}</div></td></tr>`}).join('')||`<tr><td colspan="7"><div class="empty">${all.length?'Ningún contrato en este estado.':'Aún no hay contratos. Se crean al facturar un cliente nuevo, o con "Agregar contrato" en la ficha.'}</div></td></tr>`}
  </tbody></table></div>${cs.length>shown.length?`<div class="bd"><button class="btn sm" data-act="kmore">Mostrar los ${cs.length} contratos</button></div>`:''}</section>
  <p class="note">El estado no se escribe: se calcula con la fecha de vencimiento vigente (la última renovación) y la Petición Administrativa. Si un contrato vence y el cliente no renueva, se inicia la PA para anular el domicilio ante el SII; una PA pendiente por más de ${S.set.plazo} días aparece como alerta en Inicio.</p></div>`;
};

V.cambio = () => {
  const grp = c => { const s=cStat(c); return s==='vig'||s==='porv'||!s?'act':'ven'; };
  const g=S.rgrp||''; const exAll=S.clients.filter(enProceso); const ex=exAll.filter(c=>!g||grp(c)===g);
  const cnt={acepta:0,noacepta:0,norenueva:0,sinresp:0,pend:0}; ex.forEach(c=>cnt[respuesta(c)]++);
  const nAct=exAll.filter(c=>grp(c)==='act').length, nVen=exAll.length-nAct, nSusp=S.clients.filter(c=>c.susp).length;
  const f=S.rfilter||''; const q=(S.rq||'').toLowerCase();
  let cs=ex.filter(c=>!f||respuesta(c)===f||(f==='sinresp'&&respuesta(c)==='pend')); if(q) cs=cs.filter(c=>(c.razon+' '+c.rut+' '+c.rep).toLowerCase().includes(q));
  const gch=(v,l,n)=>`<button class="chip" aria-pressed="${g===v}" data-rgrp="${v}">${l} · ${n}</button>`;
  const order={sinresp:0,pend:1,acepta:2,norenueva:3,noacepta:4}; cs.sort((a,b)=>order[respuesta(a)]-order[respuesta(b)]||nombre(a).localeCompare(nombre(b)));
  const tot=ex.length; const ch=(v,l,n)=>`<button class="chip" aria-pressed="${f===v}" data-rfilter="${v}">${l}${n!=null?' · '+n:''}</button>`;
  return top('Cambio de dirección',`<button class="btn hide-sm" data-act="export" data-what="cambio">${ico('dl')}Exportar</button>`) + `<div class="content">
  <div class="toolbar"><span class="pill acc">${ico('move','style="width:12px;height:12px"')}Nueva dirección: ${esc(S.set.nuevaDir)}</span><span class="sp"></span><div class="chips"><span style="font-size:12.5px;color:var(--muted)">Reciben el aviso:</span>${gch('','Todos',exAll.length)}${gch('act','Activos',nAct)}${gch('ven','Vencidos',nVen)}</div></div>
  <section class="card"><div class="bd" style="display:flex;flex-direction:column;gap:12px">
    <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><span style="font-family:var(--f-display);font-size:28px;font-weight:800" class="num">${cnt.acepta+cnt.noacepta+cnt.norenueva}</span><span style="color:var(--muted)">de ${tot} clientes ${g==='act'?'activos':g==='ven'?'vencidos':'existentes'} ya respondieron</span><span class="sp" style="flex:1"></span><span style="font-size:12.5px;color:var(--faint)">${nSusp} suspendidos (PA enviada) quedan fuera</span></div>
    <div class="stack">${tot?['acepta','norenueva','noacepta','sinresp','pend'].map(k=>`<span style="width:${cnt[k]/tot*100}%;background:${RESP[k][2]}" title="${RESP[k][0]}: ${cnt[k]}"></span>`).join(''):''}</div>
    <div class="legend">${['acepta','norenueva','noacepta','sinresp','pend'].map(k=>`<span><i style="background:${RESP[k][2]}"></i>${RESP[k][0]} <b class="num" style="color:var(--fg)">${cnt[k]}</b></span>`).join('')}</div>
  </div></section>
  <div class="toolbar"><div class="search" style="width:100%;max-width:360px">${ico('search')}<input id="q-cambio" type="search" placeholder="Buscar por empresa o RUT" value="${esc(S.rq||'')}" aria-label="Buscar en cambio de dirección"></div><span class="sp"></span>
    <div class="chips">${ch('','Todos',tot)}${ch('sinresp','Sin respuesta',cnt.sinresp+cnt.pend)}${ch('acepta','Acepta',cnt.acepta)}${ch('noacepta','No acepta',cnt.noacepta)}${ch('norenueva','No renueva',cnt.norenueva)}</div></div>
  <section class="card"><div class="tblwrap"><table class="tbl cards"><thead><tr><th>Cliente</th><th>Respuesta</th><th>Etapa</th><th>Registrar respuesta</th></tr></thead><tbody>
  ${cs.slice(0,S.rmore?9999:80).map(c=>{const r=respuesta(c);return `<tr><td><a href="#cliente-${c.id}" style="color:inherit;text-decoration:none"><div class="t">${esc(nombre(c))}</div><div class="s"><span class="mono">${esc(c.rut)}</span> ${curK(c)?kPill(curK(c)):''} ${contactoPill(c)}</div></a></td>
    <td><span class="pill ${RESP[r][1]}">${RESP[r][0]}</span></td><td class="hide-sm"><span class="s">${esc(SHORT[c.stage])}${c.stage==='contactado'?' · '+daysIn(c)+' d':''}</span></td>
    <td style="grid-column:1/-1">${r==='pend'||r==='sinresp'?`<div class="chips">${r==='pend'?`<button class="btn sm" data-act="contactar" data-id="${c.id}">Lo contacté</button>`:''}<button class="btn sm" style="color:var(--ok)" data-act="acepta" data-id="${c.id}">Acepta</button><button class="btn sm" style="color:var(--bad)" data-act="baja" data-id="${c.id}" data-bt="No acepta el cambio">No acepta</button><button class="btn sm" style="color:var(--warn)" data-act="baja" data-id="${c.id}" data-bt="No renueva">No renueva</button></div>`:`<a class="link" href="#cliente-${c.id}">Ver ficha</a>`}</td></tr>`}).join('')||`<tr><td colspan="4"><div class="empty">${exAll.length?'Ningún cliente con este filtro.':'Aún no hay clientes existentes. Regístralos con <a class="link" href="#nuevo">+ Nuevo cliente</a> y el tipo "Cambio de dirección".'}</div></td></tr>`}
  </tbody></table></div>${cs.length>80&&!S.rmore?`<div class="bd"><button class="btn sm" data-act="rmore">Mostrar los ${cs.length}</button></div>`:''}</section>
  <p class="note">Al marcar <b>Acepta</b>, el cliente sigue las etapas del cambio de dirección (nuevo contrato, clave, cambio y aviso). Al marcar <b>No acepta</b> o <b>No renueva</b>, queda dado de baja con su motivo.</p></div>`;
};

function monthStats(y,m){
  const start=`${y}-${pad(m+1)}-01`; const endD=new Date(y,m+1,0); const end=iso(endD); const snap = end>TODAY_ISO?TODAY_ISO:end;
  const r={cerrados:[],porFirmar:[],sinResp:[],enProceso:[],noAcepta:[],noRenueva:[],ingreso:0,facturas:[],renov:[],otros:[],pa:[]};
  S.clients.forEach(c=>{
    const fin=c.hist.find(h=>h.k==='facturado'||h.k==='notificado'); if(fin && fin.f>=start && fin.f<=end) r.cerrados.push(c);
    if(c.baja && c.baja.f>=start && c.baja.f<=end) (c.baja.t==='No renueva'?r.noRenueva:r.noAcepta).push(c);
    const s=stageAt(c,snap); if(s&&POR_FIRMAR.includes(s)) r.porFirmar.push(c); if(s&&SIN_RESP.includes(s)) r.sinResp.push(c);
    if(s&&!POR_FIRMAR.includes(s)&&!SIN_RESP.includes(s)&&!(ST[s]&&ST[s].fin)) r.enProceso.push(c);
    if(c.factura && c.factura.f>=start && c.factura.f<=end){ r.ingreso+=Number(c.factura.monto)||0; r.facturas.push(c); }
    c.contratos.forEach(k=>k.renov.forEach(rv=>{ if(rv.f>=start && rv.f<=end && Number(rv.monto)){ r.ingreso+=Number(rv.monto)||0; r.renov.push(c); } }));
    (c.pagos||[]).forEach(pg=>{ if(pg.f>=start && pg.f<=end){ r.ingreso+=Number(pg.monto)||0; r.otros.push(c); } });
    const k=curK(c); if(k && k.pa && k.pa.env && k.pa.env>=start && k.pa.env<=end) r.pa.push(c);
  });
  return r;
}
const curYM = () => { const d=parse(TODAY_ISO); return d.getFullYear()+'-'+d.getMonth(); };
V.reporte = () => {
  const ym=(S.rmonth||curYM()).split('-').map(Number); const y=ym[0], m=ym[1];
  const r=monthStats(y,m); const t=parse(TODAY_ISO); const months=[]; for(let i=11;i>=0;i--){ const d=new Date(t.getFullYear(),t.getMonth()-i,1); months.push([d.getFullYear(),d.getMonth()]); }
  const series=months.slice(-6).map(([yy,mm])=>({yy,mm,v:monthStats(yy,mm).cerrados.length})); const mx=Math.max(1,...series.map(s=>s.v));
  const tile=(l,v,n,cls)=>`<div class="kpi ${cls||''}"><span class="l">${l}</span><span class="v">${v}</span><span class="n">${n}</span></div>`;
  const isCur = y===t.getFullYear()&&m===t.getMonth();
  return top('Reporte mensual',`<button class="btn" data-act="estado">${ico('description')}<span class="hide-sm">Reporte de Estado</span></button><button class="btn" data-act="export" data-what="reporte">${ico('dl')}<span class="hide-sm">Exportar a Excel</span></button>`) + `<div class="content">
  <div class="toolbar"><div class="field" style="flex-direction:row;align-items:center;gap:8px"><label for="rmonth">Mes</label><select class="inp" id="rmonth" style="width:auto">${months.slice().reverse().map(([yy,mm])=>`<option value="${yy}-${mm}" ${yy===y&&mm===m?'selected':''}>${MESL[mm]} ${yy}</option>`).join('')}</select></div>
    <span class="sp"></span><span class="pill">${isCur?'Mes en curso · al '+fdate(TODAY_ISO):'Cierre al '+fdate(iso(new Date(y,m+1,0)))}</span></div>
  <div class="kpis kpis3">
    ${tile('Cerrados',r.cerrados.length,'nuevos facturados y cambios notificados','ok')}
    ${tile('Por firmar',r.porFirmar.length,'con contrato enviado al cierre','warn')}
    ${tile('Sin respuesta',r.sinResp.length,'esperando datos, firma o respuesta')}
    ${tile('No aceptan el cambio',r.noAcepta.length,'bajas del mes','bad')}
    ${tile('No renuevan',r.noRenueva.length,'bajas del mes','bad')}
    ${tile('Ingreso del mes',clp(r.ingreso),r.facturas.length+' '+(r.facturas.length===1?'factura nueva':'facturas nuevas')+(r.renov.length?', '+r.renov.length+(r.renov.length===1?' renovación':' renovaciones'):'')+(r.otros.length?', '+r.otros.length+(r.otros.length===1?' otro pago':' otros pagos'):''),'ok')}
  </div>
  <div class="g2">
    <section class="card"><div class="hd"><h2>Cerrados por mes</h2><span class="sub">últimos 6 meses</span></div><div class="bd"><div class="bars">${series.map(s=>`<div class="b ${s.yy===y&&s.mm===m?'cur':''}"><span class="v">${s.v}</span><span class="bar" style="height:${s.v/mx*100}%"></span><span class="x">${MES[s.mm]}</span></div>`).join('')}</div></div></section>
    <section class="card"><div class="hd"><h2>Detalle de ${MESL[m].toLowerCase()}</h2></div><div class="list">
      ${[['Cerrados',r.cerrados],['No aceptan',r.noAcepta],['No renuevan',r.noRenueva],['Por firmar',r.porFirmar],['Sin respuesta',r.sinResp],['En proceso',r.enProceso]].map(([l,arr])=>arr.length?`<div class="row" style="background:var(--surface-2);font-size:12px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.06em;padding:7px 16px;min-height:0">${l}</div>`+arr.map(c=>clientRow(c,c.factura&&l==='Cerrados'?`<span class="num" style="font-size:12.5px">${clp(c.factura.monto)}</span>`:'')).join(''):'').join('')||'<div class="empty">Sin movimientos este mes.</div>'}
    </div></section>
  </div>
  <p class="note">"Sin respuesta" cuenta los casos que esperan algo del cliente: datos de la empresa, datos del contrato, respuesta al cambio o la clave. "Por firmar" cuenta los contratos enviados sin firma. "En proceso" son los demás casos abiertos al cierre del mes, por ejemplo los que esperan un paso tuyo, la respuesta del SII o la factura. El ingreso suma las facturas nuevas del mes las renovaciones y los otros pagos registrados en el historial de pagos de cada cliente; los cambios de dirección siguen su facturación existente.</p></div>`;
};

V.ajustes = () => top('Ajustes') + `<div class="content" style="max-width:900px">
  <section class="card"><div class="hd"><h2>Apariencia</h2><span class="sub">cada equipo recuerda su elección</span></div><div class="bd"><div class="chips">${[['light','Claro'],['dark','Oscuro'],['system','Igual que el equipo']].map(([v,l])=>`<button class="chip" data-th="${v}" aria-pressed="${S.theme===v}">${l}</button>`).join('')}</div></div></section>
  <section class="card"><div class="hd"><h2>Alertas</h2><span class="sub">se aplican en todos los equipos</span></div><div class="bd fgrid">
    <div class="field"><label for="set-plazo">Un caso se marca atrasado después de</label><div style="display:flex;gap:8px;align-items:center"><input type="number" inputmode="numeric" min="1" max="30" class="inp" id="set-plazo" value="${S.set.plazo}" style="width:90px"><span>días corridos sin moverse</span></div></div>
    <div class="field"><label for="set-anticipo">Avisar del vencimiento del contrato con</label><div style="display:flex;gap:8px;align-items:center"><input type="number" inputmode="numeric" min="1" max="120" class="inp" id="set-anticipo" value="${S.set.anticipo}" style="width:90px"><span>días de anticipación</span></div></div></div></section>
  <section class="card"><div class="hd"><h2>Planes y dirección</h2></div><div class="bd fgrid">
    ${['Anual','Semestral','Trimestral'].map(p=>`<div class="field"><label for="set-m-${p}">Valor plan ${p.toLowerCase()} (CLP, IVA incluido)</label><input type="number" inputmode="numeric" class="inp" id="set-m-${p}" data-monto="${p}" value="${montoDe(p)||''}"></div>`).join('')}
    <div class="field"><label for="set-dir">Nueva dirección de OfiAmérica</label><input class="inp" id="set-dir" value="${esc(S.set.nuevaDir)}"></div></div></section>
  ${ajustesExtra()}
  <section class="card"><div class="hd"><h2>Tu cuenta</h2></div><div class="bd fgrid">
    <div class="field"><label for="set-name">Tu nombre</label><div style="display:flex;gap:8px"><input class="inp" id="set-name" value="${esc(S.user&&S.user.name||'')}" placeholder="Cómo te saluda la app"><button class="btn" data-act="savename">Guardar</button></div></div>
    <div class="field"><label>Correo de acceso</label><div class="inp" style="display:flex;align-items:center;color:var(--muted)">${esc(S.user?S.user.email:'')}</div></div>
    <div class="field full"><button class="btn" data-act="chpass" style="align-self:flex-start">${ico('key')}Cambiar contraseña</button></div></div>
    <div class="list"><div class="row"><div class="main-t"><div class="t" style="color:var(--muted)">Invitar a otra persona</div><div class="s">Más adelante: cada cambio ya guarda quién lo hizo y cuándo.</div></div><div class="r"><button class="btn sm" disabled>Invitar</button></div></div></div></section>
  <section class="card"><div class="hd"><h2>Instalar la aplicación</h2><span class="sub">los mismos datos en todos los equipos</span></div><div class="bd g2" style="gap:16px">
    <div style="display:flex;gap:10px">${ico('phone','style="width:26px;height:26px;color:var(--accent)"')}<div><b>iPhone</b><ol style="margin:6px 0 0;padding-left:18px;color:var(--muted);font-size:13px"><li>Abre esta página en Safari.</li><li>Toca Compartir (el cuadrado con la flecha) y luego "Agregar a pantalla de inicio".</li><li>Se abre a pantalla completa, como una app.</li></ol></div></div>
    <div style="display:flex;gap:10px">${ico('win','style="width:26px;height:26px;color:var(--accent)"')}<div><b>Windows</b><ol style="margin:6px 0 0;padding-left:18px;color:var(--muted);font-size:13px"><li>Abre esta página en Edge o Chrome.</li><li>Pulsa el ícono "Instalar" en la barra de direcciones.</li><li>Queda en el menú Inicio como un programa más.</li></ol></div></div></div>
    <div class="bd" style="border-top:1px solid var(--line);display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span style="color:var(--muted);font-size:13px;flex:1;min-width:200px">Versión ${__APP_VERSION__}. Las mejoras llegan solas: al abrir la app, si hay una versión nueva, se actualiza en segundos.</span><button class="btn sm" data-act="checkupd">${ico('sync','style="width:16px;height:16px"')}Buscar actualización</button></div></section>
  <section class="card"><div class="hd"><h2>Datos y respaldo</h2></div><div class="list">
    <div class="row"><div class="main-t"><div class="t">Reporte de Estado</div><div class="s">Excel con el formato de CLIENTES FOCUS: cartera y resumen</div></div><div class="r"><button class="btn sm" data-act="estado">Descargar</button></div></div>
    <div class="row"><div class="main-t"><div class="t">Exportar todo a Excel</div><div class="s">Clientes, contratos, bitácora y facturas, en cualquier momento</div></div><div class="r"><button class="btn sm" data-act="export" data-what="todo">${ico('dl')}Exportar</button></div></div>
    <div class="row"><div class="main-t"><div class="t">Descargar respaldo completo</div><div class="s">Archivo con toda la información, para guardarlo donde quieras</div></div><div class="r"><button class="btn sm" data-act="backup">${ico('dl')}Descargar</button></div></div>
    <div class="row"><div class="main-t"><div class="t">Cerrar sesión</div><div class="s">${MODE==='local'?'Modo local de prueba: los datos quedan solo en este equipo':'Los datos quedan guardados en la nube'}</div></div><div class="r"><button class="btn sm" data-act="logout">${ico('out')}Salir</button></div></div></div></section></div>`;

V.mas = () => top('Más') + `<div class="content"><section class="card"><div class="list">
  ${[['facturacion','invoice','Facturación','Pendientes de facturar y facturas'],['contratos','cal','Contratos','Vencimientos, renovaciones y Petición Administrativa'],['reporte','report','Reporte mensual','Cerrados, por firmar, ingreso del mes'],['interesados','person_search','Interesados','Consultas y cotizaciones enviadas'+(prospAtras().length?' · '+prospAtras().length+' sin seguimiento':'')],['peticiones','gavel','Peticiones al SII','Folio y estado de cada petición'+(petAbiertas().length?' · '+petAbiertas().length+' abiertas':'')],['correspondencia','mail','Correspondencia y encomiendas','Lo que llega a la dirección'+(correoPend().length?' · '+correoPend().length+' por entregar':'')],['tablero','board','Tablero de seguimiento','Clientes por etapa'],['ajustes','gear','Ajustes','Apariencia, alertas, cuenta, respaldo']].map(([h,i,t,s])=>`<a class="row" href="#${h}">${ico(i,'style="color:var(--accent)"')}<div class="main-t"><div class="t">${t}</div>${s?`<div class="s">${s}</div>`:''}</div></a>`).join('')}
  <button class="row" data-act="logout" style="width:100%;border:0;border-top:1px solid var(--line);background:none;text-align:left">${ico('out','style="color:var(--accent)"')}<div class="main-t"><div class="t">Cerrar sesión</div></div></button>
  </div></section></div>`;

function loginView(mode){
  const reset = mode==='reset', newpass = mode==='newpass';
  return `<div class="login"><form class="box" id="${newpass?'newpassf':reset?'resetf':'loginf'}" novalidate><div style="display:flex;align-items:center;gap:10px">${LOGO}<div><div style="font-family:var(--f-display);font-weight:800;font-size:20px">OfiAmérica</div><div style="color:var(--muted);font-size:12.5px">Gestión de clientes</div></div></div>
  <section class="card"><div class="bd" style="display:flex;flex-direction:column;gap:12px;padding:18px">
    <h1 style="margin:0;font-family:var(--f-display);font-size:19px">${newpass?'Crea tu nueva contraseña':reset?'Recuperar contraseña':'Ingresar'}</h1>
    ${newpass?`<div class="field"><label for="np-1">Nueva contraseña</label><input class="inp" id="np-1" type="password" autocomplete="new-password" minlength="8"><span class="hint">Mínimo 8 caracteres.</span></div><div class="field"><label for="np-2">Repite la contraseña</label><input class="inp" id="np-2" type="password" autocomplete="new-password"></div>`
    :`<div class="field"><label for="lg-u">Correo</label><input class="inp" id="lg-u" type="email" inputmode="email" autocomplete="username" autocapitalize="off" value="${esc(lsGet('ofi-last-email',''))}"></div>
    ${reset?'<p style="margin:0;color:var(--muted);font-size:13px">Te enviaremos un correo con un enlace para crear una contraseña nueva.</p>':`<div class="field"><label for="lg-p">Contraseña</label><input class="inp" id="lg-p" type="password" autocomplete="current-password"></div>`}`}
    <div id="lg-err" role="alert" style="color:var(--bad);font-size:13px"></div>
    <button class="btn pri" type="submit" style="padding:10px">${newpass?'Guardar contraseña':reset?'Enviar correo':'Entrar'}</button>
    ${newpass?'':`<button type="button" class="link" style="font-size:13px" data-act="${reset?'tologin':'toreset'}">${reset?'Volver a ingresar':'Olvidé mi contraseña'}</button>`}
  </div></section>
  <p style="text-align:center;color:var(--faint);font-size:12px;margin:0">Los datos fiscales de los clientes son confidenciales.<br>Acceso solo con usuario y contraseña.${MODE==='local'?'<br><b>Modo local de prueba</b>: cualquier correo y contraseña sirven.':''}</p></form></div>`;
}

/* ---------- Seguimiento: WhatsApp, giro, intermediario, peticiones SII, correspondencia, rechazos, clave, interesados, mensajes ---------- */
const RECH_CAUSAS = ['Firma electrónica no validada','Falta documento o dato','Error en el contrato','Otro motivo'];
const PET_MAT = ['Cese de arriendo (anular domicilio)','Cambio de domicilio','Acreditación de domicilio','Otra'];
const PET_EST = {recibida:['Recibida',''],admitida:['Admitida','warn'],cerrada:['Cerrada','ok']};
const PET_NEXT = {recibida:'admitida',admitida:'cerrada'};
const COR_TIPOS = ['Carta','Encomienda','Documento del SII','Documento de otra institución','Otro'];
const COR_EST = {recibida:['Por avisar','warn'],avisada:['Avisado · por retirar','acc'],entregada:['Entregada','ok']};
const sinTilde = s => String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
// Giros a revisar: palabras de Ajustes que aparecen al inicio de una palabra del giro.
function giroRiesgo(g){
  const t=sinTilde(g); if(!t) return [];
  const kws=String(S.set.giros||'').split(',').map(x=>x.trim()).filter(Boolean);
  const hit=kws.filter(k=>{ const kk=sinTilde(k).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); return new RegExp('(^|[^a-z0-9])'+kk).test(t); });
  return hit.filter((k,i)=>!hit.some((o,j)=>j!==i && sinTilde(o)!==sinTilde(k) && sinTilde(k).startsWith(sinTilde(o))));
}
const giroWarn = g => { const r=giroRiesgo(g); return r.length?`<span style="color:var(--warn);font-weight:600">${ico('alert','style="width:13px;height:13px;vertical-align:-2px"')} Giro a revisar (${esc(r.join(', '))}): confirma que la actividad se puede tener en una oficina virtual antes de cobrar.</span>`:''; };
const giroPill = c => giroRiesgo(c.giro).length?`<span class="pill warn" title="${esc(giroRiesgo(c.giro).join(', '))}">${ico('alert','style="width:12px;height:12px"')}Giro a revisar</span>`:'';
// WhatsApp: número en formato internacional para wa.me (Chile por defecto).
function waNum(v){ let d=String(v||'').replace(/\D/g,''); if(!d) return ''; if(d.startsWith('00')) d=d.slice(2); if(d.length===9&&d[0]==='9') d='56'+d; else if(d.length===8) d='569'+d; return d.length>=10?d:''; }
const waOf = x => waNum(x&&x.wa) || waNum(x&&x.tel);
const waLink = (n,text) => 'https://wa.me/'+n+(text?'?text='+encodeURIComponent(text):'');
const waBtn = (n,text,topbar) => n?`<a class="btn ${topbar?'':'sm'}" href="${waLink(n,text)}" target="_blank" rel="noopener" style="color:#1f9d55">${ico('chat')}<span class="${topbar?'hide-sm':''}">WhatsApp</span></a>`:'';
const intermediarios = () => [...new Set(S.clients.map(c=>(c.intermediario||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
const cliLabel = c => nombre(c)+(c.rut?' · '+c.rut:'');
const cliPicker = (id,c) => `<div class="field full"><label for="${id}">Cliente</label><input class="inp" id="${id}" list="${id}-l" value="${c?esc(cliLabel(c)):''}" placeholder="Escribe el nombre o RUT" autocomplete="off"><datalist id="${id}-l">${S.clients.slice().sort((a,b)=>nombre(a).localeCompare(nombre(b))).map(x=>`<option value="${esc(cliLabel(x))}">`).join('')}</datalist></div>`;
const cliFromPicker = v => { v=String(v||'').trim(); if(!v) return null; return S.clients.find(c=>cliLabel(c)===v) || S.clients.find(c=>nombre(c)===v) || null; };

/* Pagos sin factura (renovaciones y otros pagos con monto y sin N° de factura) */
function pagosSinFactura(c){
  const out=[];
  (c.contratos||[]).forEach((k,ki)=>(k.renov||[]).forEach((rv,ri)=>{ if(Number(rv.monto)>0 && !rv.folio) out.push({kind:'renov',ki,ri,f:rv.f,monto:Number(rv.monto),concepto:'Renovación hasta el '+fdate(rv.venc)}); }));
  (c.pagos||[]).forEach((pg,i)=>{ if(Number(pg.monto)>0 && !pg.folio) out.push({kind:'pago',i,f:pg.f,monto:Number(pg.monto),concepto:pg.concepto||'Otro pago'}); });
  return out;
}
const allPagosSF = () => { const o=[]; S.clients.forEach(c=>pagosSinFactura(c).forEach(x=>o.push(Object.assign({c},x)))); return o.sort((a,b)=>(a.f||'').localeCompare(b.f||'')); };
function folioModal(c,x){
  modal({title:'Registrar factura del pago',desc:esc(nombre(c))+' · '+esc(x.concepto)+' · '+clp(x.monto)+' pagado el '+fdate(x.f),ok:'Guardar factura',
    body:`<div class="fgrid"><div class="field"><label for="m-fo">N° de factura</label><input class="inp mono" id="m-fo" inputmode="numeric"></div>${dateField('m-fof','Fecha de la factura')}</div>`,
    onOk:l=>{ const fo=l.querySelector('#m-fo').value.trim(), ff=l.querySelector('#m-fof').value; if(!fo) return 'Falta el número de factura.';
      const o = x.kind==='renov' ? c.contratos[x.ki].renov[x.ri] : c.pagos[x.i]; if(!o) return 'No se encontró el pago.';
      o.folio=fo; o.fFact=ff; note(c,ff||TODAY_ISO,'Factura N° '+fo+' emitida por '+x.concepto.toLowerCase()+' ('+clp(x.monto)+').'); save(c); render(true); toast('Factura registrada'); }});
}

/* Clave SII: no se guarda; solo se marca recibida y el recordatorio de cambio */
const claveRecF = c => { const h=(c.hist||[]).find(x=>x.k==='clave'); return h?h.f:(c.claveF||''); };
const tramiteHecho = c => c.tipo!=='C' || ['cambiado','notificado'].includes(c.stage) || (c.tipo==='D');
const clavePend = c => !!claveRecF(c) && (!c.claveBorrada || (tramiteHecho(c) && !c.claveAviso));
function claveCard(c){
  const rf=claveRecF(c); if(c.tipo==='D' && !rf) return '';
  const chk=(on,act,l,sub)=>`<button class="row" data-x="${act}" data-id="${c.id}" style="width:100%;border:0;border-top:1px solid var(--line);background:none;text-align:left;cursor:pointer"><span class="ico" style="color:${on?'var(--ok)':'var(--faint)'}">${on?'check_box':'check_box_outline_blank'}</span><div class="main-t"><div class="t" style="white-space:normal">${l}</div><div class="s" style="white-space:normal">${on?'Hecho el '+fdate(on):sub}</div></div></button>`;
  return `<section class="card"><div class="hd">${ico('lock','style="color:var(--accent)"')}<h2>Clave SII del cliente</h2><span class="sp"></span>${rf&&!c.claveAviso?`<button class="btn sm" data-x="msg" data-id="${c.id}" data-tpl="clave">Mensaje</button>`:''}</div>
    <div class="bd" style="padding-bottom:8px;color:var(--muted);font-size:13px">${rf?'<b style="color:var(--fg)">Recibida el '+fdate(rf)+'.</b> ':'Aún no recibida. '}El sistema nunca guarda la clave: úsala fuera de la aplicación.${!rf&&c.tipo!=='C'?` <button class="link" data-x="claveRec" data-id="${c.id}" style="background:none;border:0;padding:0;font:inherit;cursor:pointer">Marcar clave recibida</button>`:''}${!rf&&c.tipo==='C'?' En el cambio de dirección se marca con el paso "Recibí la clave del cliente".':''}</div>
    ${rf?`<div class="list">${chk(c.claveBorrada,'claveBorr','Borré los mensajes con la clave','En el correo y en WhatsApp, una vez usada.')}${chk(c.claveAviso,'claveAv','Le pedí al cliente que cambie su clave',tramiteHecho(c)?'El trámite ya terminó: conviene avisarle hoy.':'Cuando el SII apruebe el cambio.')}</div>`:''}</section>`;
}

/* Rechazos del SII (todos los casos) */
function rechazosCard(c){
  if(c.tipo==='D' && !c.rechazos.length) return '';
  const viaStage = c.stage==='firma_doc'||c.stage==='sii_c';
  return `<section class="card"><div class="hd">${ico('alert','style="color:var(--bad)"')}<h2>Rechazos del SII</h2><span class="sub">${c.rechazos.length||'ninguno'}</span><span class="sp"></span><button class="btn sm" data-x="rech" data-id="${c.id}">${ico('plus','style="width:14px;height:14px"')}Registrar rechazo</button></div>
    ${c.rechazos.length?`<div class="list">${c.rechazos.map((r,i)=>({r,i})).reverse().map(({r,i})=>`<div class="row wrap"><div class="main-t"><div class="t" style="white-space:normal">${esc(r.causa||'Rechazo')} · ${fdate(r.f)}</div><div class="s" style="white-space:normal">${esc(r.motivo||'')}</div></div><div class="r">${r.fReint?`<span class="pill ok">Reintento ${fshort(r.fReint)}</span>`:`<button class="btn sm" data-x="rechReint" data-id="${c.id}" data-i="${i}">Reintenté</button>`}<button class="btn sm ghost" data-x="rechDel" data-id="${c.id}" data-i="${i}" aria-label="Borrar rechazo">${ico('trash','style="width:14px;height:14px"')}</button></div></div>`).join('')}</div>`:`<div class="bd" style="color:var(--muted);font-size:13px">${viaStage?'Si el SII rechaza, el caso vuelve a quedar en tus manos hasta reenviar.':'Registra aquí si el SII rechaza la acreditación o el cambio (por ejemplo, porque no validó la firma electrónica).'}</div>`}</section>`;
}
function rechazoModal(c){
  if(c.stage==='firma_doc'||c.stage==='sii_c'){ const a=ACTIONS[c.stage](c).find(x=>x.modal==='rech'); if(a){ doAction(c,a,TODAY_ISO); return; } }
  modal({title:'Registrar rechazo del SII',desc:esc(nombre(c))+'. Queda en la ficha y en la bitácora; la etapa no cambia.',ok:'Registrar rechazo',danger:true,
    body:`<div class="fgrid">${dateField('m-rf','Fecha del rechazo')}<div class="field"><label for="m-rc">Causa</label><select class="inp" id="m-rc">${RECH_CAUSAS.map(x=>`<option>${x}</option>`).join('')}</select></div><div class="field full"><label for="m-rm">Motivo</label><textarea class="inp" id="m-rm" placeholder="Ej.: no pudo validar la firma electrónica; pide firma avanzada o ante notario"></textarea></div></div>`,
    onOk:l=>{ const f=l.querySelector('#m-rf').value, causa=l.querySelector('#m-rc').value, m=l.querySelector('#m-rm').value.trim(); if(!m) return 'Escribe el motivo del rechazo.';
      c.rechazos.push({id:uid(),f,causa,motivo:m,fReint:''}); note(c,f,'El SII rechazó ('+causa.toLowerCase()+'): '+m); save(c); render(true); toast('Rechazo registrado'); }});
}

/* Peticiones administrativas al SII */
const petList = () => { const o=[]; S.clients.forEach(c=>(c.peticiones||[]).forEach((p,i)=>o.push({c,p,i}))); return o; };
const petAbiertas = () => petList().filter(x=>x.p.estado!=='cerrada');
const petDesde = p => { const h=(p.hist||[]); return h.length?h[h.length-1].f:p.f; };
const petPill = p => `<span class="pill ${PET_EST[p.estado]?PET_EST[p.estado][1]:''}">${PET_EST[p.estado]?PET_EST[p.estado][0]:esc(p.estado)}</span>`;
function petRow(c,p,i,showCli){
  const nx=PET_NEXT[p.estado]; const d=diffDays(petDesde(p),TODAY_ISO);
  return `<div class="row wrap">${showCli?tchip(c.tipo):ico('gavel','style="color:var(--accent)"')}<a class="main-t" ${showCli?`href="#cliente-${c.id}"`:''} style="text-decoration:none;color:inherit"><div class="t" style="white-space:normal">${showCli?esc(nombre(c))+' · ':''}${esc(p.materia||'Petición')}</div><div class="s" style="white-space:normal">${p.folio?'Folio <span class="mono">'+esc(p.folio)+'</span> · ':'Sin folio · '}ingresada el ${fdate(p.f)}${p.estado!=='cerrada'?' · '+d+' d en este estado':' · cerrada el '+fdate(petDesde(p))}${p.nota?' · '+esc(p.nota):''}</div></a>
    <div class="r">${petPill(p)}${nx?`<button class="btn sm" data-x="petNext" data-id="${c.id}" data-i="${i}">${PET_EST[nx][0]}</button>`:''}<button class="btn sm ghost" data-x="petEdit" data-id="${c.id}" data-i="${i}" aria-label="Editar petición">${ico('edit','style="width:14px;height:14px"')}</button></div></div>`;
}
function peticionesCard(c){
  return `<section class="card"><div class="hd">${ico('gavel','style="color:var(--accent)"')}<h2>Peticiones al SII</h2><span class="sub">${c.peticiones.length?c.peticiones.filter(p=>p.estado!=='cerrada').length+' abiertas':'ninguna'}</span><span class="sp"></span><button class="btn sm" data-x="petAdd" data-id="${c.id}">${ico('plus','style="width:14px;height:14px"')}Registrar</button></div>
    ${c.peticiones.length?`<div class="list">${c.peticiones.map((p,i)=>({p,i})).reverse().map(({p,i})=>petRow(c,p,i,false)).join('')}</div>`:'<div class="bd" style="color:var(--muted);font-size:13px">Peticiones administrativas con su folio y estado (recibida, admitida o cerrada). Ej.: cese de arriendo para anular el domicilio.</div>'}</section>`;
}
function petModal(c,i){
  const p = i!=null ? c&&c.peticiones[i] : null; const nuevo=!p;
  modal({title:nuevo?'Registrar petición al SII':'Editar petición al SII',desc:c?esc(nombre(c)):'Petición administrativa con su folio y estado.',ok:nuevo?'Registrar':'Guardar',
    body:`<div class="fgrid">${c?'':cliPicker('m-pc',null)}${dateField('m-pf','Fecha de ingreso',p?p.f:'')}<div class="field"><label for="m-pfo">Folio</label><input class="inp mono" id="m-pfo" value="${esc(p?p.folio:'')}" placeholder="opcional"></div>
      <div class="field"><label for="m-pm">Materia</label><select class="inp" id="m-pm">${PET_MAT.map(x=>`<option ${p&&p.materia===x?'selected':''}>${x}</option>`).join('')}</select></div>
      <div class="field"><label for="m-pe">Estado</label><select class="inp" id="m-pe">${Object.keys(PET_EST).map(k=>`<option value="${k}" ${(p?p.estado:'recibida')===k?'selected':''}>${PET_EST[k][0]}</option>`).join('')}</select></div>
      <div class="field full"><label for="m-pn">Nota o resultado</label><input class="inp" id="m-pn" value="${esc(p?p.nota||'':'')}" placeholder="Ej.: SII anotó el término de domicilio"></div></div>
      ${nuevo?'':`<button type="button" class="btn sm danger" data-x="petDel" data-id="${c.id}" data-i="${i}" style="align-self:flex-start">${ico('trash','style="width:14px;height:14px"')}Borrar petición</button>`}`,
    onOk:l=>{ const cc=c||cliFromPicker(l.querySelector('#m-pc').value); if(!cc) return 'Elige un cliente de la lista.';
      const f=l.querySelector('#m-pf').value||TODAY_ISO, folio=l.querySelector('#m-pfo').value.trim(), materia=l.querySelector('#m-pm').value, estado=l.querySelector('#m-pe').value, nota=l.querySelector('#m-pn').value.trim();
      if(nuevo){ cc.peticiones.push({id:uid(),f,folio,materia,estado,hist:[{e:estado,f}],nota}); note(cc,f,'Petición al SII ingresada: '+materia+(folio?' (folio '+folio+')':'')+'.'); }
      else { const prev=p.estado; Object.assign(p,{f,folio,materia,estado,nota}); p.hist=p.hist||[]; if(prev!==estado){ p.hist.push({e:estado,f:TODAY_ISO}); note(cc,TODAY_ISO,'Petición al SII '+(folio?folio+' ':'')+'quedó '+PET_EST[estado][0].toLowerCase()+'.'); } }
      save(cc); render(true); toast(nuevo?'Petición registrada':'Petición guardada'); }});
}
V.peticiones = () => {
  const all=petList(); const f=S.pfilter==null?'abiertas':S.pfilter;
  const cnt={recibida:0,admitida:0,cerrada:0}; all.forEach(x=>{ if(cnt[x.p.estado]!=null) cnt[x.p.estado]++; });
  const ym=TODAY_ISO.slice(0,7); const mes=all.filter(x=>(x.p.f||'').slice(0,7)===ym).length;
  let ls=all.filter(x=>f==='todas'||(f==='abiertas'?x.p.estado!=='cerrada':x.p.estado===f));
  const q=sinTilde(S.pq||''); if(q) ls=ls.filter(x=>sinTilde([nombre(x.c),x.c.rut,x.p.folio,x.p.materia].join(' ')).includes(q));
  ls.sort((a,b)=>(a.p.estado==='cerrada')-(b.p.estado==='cerrada')||petDesde(a.p).localeCompare(petDesde(b.p)));
  const ch=(v,l,n)=>`<button class="chip" aria-pressed="${f===v}" data-x="pfilter" data-v="${v}">${l}${n!=null?' · '+n:''}</button>`;
  return top('Peticiones al SII',`<button class="btn" data-act="export" data-what="peticiones">${ico('dl')}<span class="hide-sm">Exportar</span></button><button class="btn pri" data-x="petAdd">${ico('plus')}<span class="hide-sm">Registrar petición</span></button>`) + `<div class="content">
    <div class="kpis"><div class="kpi"><span class="l">Recibidas</span><span class="v">${cnt.recibida}</span><span class="n">esperando que el SII las admita</span></div><div class="kpi warn"><span class="l">Admitidas</span><span class="v">${cnt.admitida}</span><span class="n">en revisión</span></div><div class="kpi ok"><span class="l">Cerradas</span><span class="v">${cnt.cerrada}</span><span class="n">terminadas</span></div><div class="kpi"><span class="l">Ingresadas este mes</span><span class="v">${mes}</span><span class="n">${MESL[parse(TODAY_ISO).getMonth()].toLowerCase()}</span></div></div>
    <div class="toolbar"><div class="search" style="width:100%;max-width:360px">${ico('search')}<input id="q-pet" type="search" placeholder="Buscar por cliente, RUT o folio" value="${esc(S.pq||'')}" aria-label="Buscar peticiones"></div><span class="sp"></span><div class="chips">${ch('abiertas','Abiertas',cnt.recibida+cnt.admitida)}${ch('recibida','Recibidas',cnt.recibida)}${ch('admitida','Admitidas',cnt.admitida)}${ch('cerrada','Cerradas',cnt.cerrada)}${ch('todas','Todas',all.length)}</div></div>
    <section class="card"><div class="list">${ls.map(x=>petRow(x.c,x.p,x.i,true)).join('')||`<div class="empty">${all.length?'No hay peticiones en este filtro.':'Aún no hay peticiones registradas. Usa "Registrar petición", o se crean solas al marcar "PA enviada" en un contrato vencido.'}</div>`}</div></section>
    <p class="note">Las más antiguas sin cerrar aparecen primero. Cuando envías la Petición Administrativa de un contrato vencido ("Envié la PA al SII"), se registra aquí como recibida.</p></div>`;
};

/* Correspondencia y encomiendas */
const corList = () => { const o=[]; S.clients.forEach(c=>(c.correo||[]).forEach((x,i)=>o.push({c,x,i}))); (S.set.correoSueltos||[]).forEach((x,i)=>o.push({c:null,x,i})); return o; };
const correoPend = () => corList().filter(o=>o.x.estado!=='entregada');
function corRow(c,x,i,showCli){
  const who = c ? esc(nombre(c)) : esc(x.dest||'Sin cliente identificado');
  const d=diffDays(x.f,TODAY_ISO);
  const ref=c?c.id:'';
  return `<div class="row wrap">${ico(x.tipo==='Encomienda'?'inventory_2':'mail','style="color:var(--accent)"')}<a class="main-t" ${showCli&&c?`href="#cliente-${c.id}"`:''} style="text-decoration:none;color:inherit"><div class="t" style="white-space:normal">${showCli?who+' · ':''}${esc(x.tipo||'Correspondencia')}${x.remitente?' de '+esc(x.remitente):''}</div><div class="s" style="white-space:normal">Llegó el ${fdate(x.f)}${x.estado!=='entregada'?' · hace '+d+' d':''}${x.fAviso?' · avisado el '+fdate(x.fAviso):''}${x.fEntrega?' · entregada el '+fdate(x.fEntrega):''}${x.desc?' · '+esc(x.desc):''}${!c?' · <i>no corresponde a un cliente registrado</i>':''}</div></a>
    <div class="r"><span class="pill ${COR_EST[x.estado][1]}">${COR_EST[x.estado][0]}</span>${x.estado==='recibida'&&c?`<button class="btn sm" data-x="corAviso" data-id="${ref}" data-i="${i}">Avisar</button>`:''}${x.estado!=='entregada'?`<button class="btn sm" data-x="corEntr" data-id="${ref}" data-i="${i}">Entregada</button>`:''}<button class="btn sm ghost" data-x="corDel" data-id="${ref}" data-i="${i}" aria-label="Borrar registro">${ico('trash','style="width:14px;height:14px"')}</button></div></div>`;
}
function correoCard(c){
  const pend=c.correo.filter(x=>x.estado!=='entregada').length;
  if(c.tipo==='D' && !c.correo.length) return '';
  return `<section class="card"><div class="hd">${ico('mail','style="color:var(--accent)"')}<h2>Correspondencia y encomiendas</h2><span class="sub">${c.correo.length?(pend?pend+' por entregar':'todo entregado'):'nada registrado'}</span><span class="sp"></span><button class="btn sm" data-x="corAdd" data-id="${c.id}">${ico('plus','style="width:14px;height:14px"')}Registrar</button></div>
    ${c.correo.length?`<div class="list">${c.correo.map((x,i)=>({x,i})).reverse().slice(0,S.corMore===c.id?999:6).map(({x,i})=>corRow(c,x,i,false)).join('')}</div>${c.correo.length>6&&S.corMore!==c.id?`<div class="bd"><button class="btn sm" data-x="corMore" data-id="${c.id}">Ver los ${c.correo.length}</button></div>`:''}`:''}</section>`;
}
function correoModal(c){
  modal({title:'Registrar correspondencia o encomienda',desc:c?esc(nombre(c)):'Lo que llegó a '+esc(S.set.nuevaDir)+'. Si no es de un cliente registrado, escribe el destinatario.',ok:'Registrar',
    body:`<div class="fgrid">${c?'':cliPicker('m-cc',null)+`<div class="field full"><label for="m-cd">Destinatario, si no es un cliente registrado</label><input class="inp" id="m-cd" placeholder="Ej.: llegó por error a nombre de otra empresa"></div>`}
      ${dateField('m-cf','Fecha en que llegó')}<div class="field"><label for="m-ct">Tipo</label><select class="inp" id="m-ct">${COR_TIPOS.map(x=>`<option>${x}</option>`).join('')}</select></div>
      <div class="field"><label for="m-cr">Remitente</label><input class="inp" id="m-cr" placeholder="Ej.: SII, Tesorería, Correos de Chile"></div><div class="field"><label for="m-cx">Descripción</label><input class="inp" id="m-cx" placeholder="Ej.: sobre certificado, caja pequeña"></div></div>`,
    onOk:l=>{ const f=l.querySelector('#m-cf').value||TODAY_ISO; const it={id:uid(),f,tipo:l.querySelector('#m-ct').value,remitente:l.querySelector('#m-cr').value.trim(),desc:l.querySelector('#m-cx').value.trim(),estado:'recibida',fAviso:'',fEntrega:''};
      let cc=c; if(!cc){ const v=l.querySelector('#m-cc').value.trim(); cc=cliFromPicker(v); if(!cc){ const dest=l.querySelector('#m-cd').value.trim()||v; if(!dest) return 'Elige un cliente de la lista o escribe el destinatario.'; it.dest=dest; S.set.correoSueltos=(S.set.correoSueltos||[]).concat([it]); saveSettings(); render(true); toast('Registrado sin cliente'); return; } }
      cc.correo.push(it); note(cc,f,'Llegó '+it.tipo.toLowerCase()+(it.remitente?' de '+it.remitente:'')+' a la dirección.'); save(cc); render(true); toast('Correspondencia registrada'); }});
}
V.correspondencia = () => {
  const all=corList(); const f=S.cofilter||'pend';
  const cnt={recibida:0,avisada:0,entregada:0}; all.forEach(o=>cnt[o.x.estado]++);
  let ls=all.filter(o=>f==='todas'||(f==='pend'?o.x.estado!=='entregada':o.x.estado===f));
  ls.sort((a,b)=>(a.x.estado==='entregada')-(b.x.estado==='entregada')||(f==='entregada'||f==='todas'?b.x.f.localeCompare(a.x.f):a.x.f.localeCompare(b.x.f)));
  const ch=(v,l,n)=>`<button class="chip" aria-pressed="${f===v}" data-x="cofilter" data-v="${v}">${l}${n!=null?' · '+n:''}</button>`;
  return top('Correspondencia',`<button class="btn" data-act="export" data-what="correspondencia">${ico('dl')}<span class="hide-sm">Exportar</span></button><button class="btn pri" data-x="corAdd">${ico('plus')}<span class="hide-sm">Registrar</span></button>`) + `<div class="content">
    <div class="kpis"><div class="kpi ${cnt.recibida?'warn':''}"><span class="l">Por avisar</span><span class="v">${cnt.recibida}</span><span class="n">el cliente aún no sabe</span></div><div class="kpi"><span class="l">Por retirar</span><span class="v">${cnt.avisada}</span><span class="n">ya avisado</span></div><div class="kpi ok"><span class="l">Entregadas</span><span class="v">${cnt.entregada}</span><span class="n">en total</span></div></div>
    <div class="toolbar"><div class="chips">${ch('pend','Pendientes',cnt.recibida+cnt.avisada)}${ch('recibida','Por avisar',cnt.recibida)}${ch('avisada','Por retirar',cnt.avisada)}${ch('entregada','Entregadas',cnt.entregada)}${ch('todas','Todas',all.length)}</div></div>
    <section class="card"><div class="list">${ls.map(o=>corRow(o.c,o.x,o.i,true)).join('')||`<div class="empty">${all.length?'Nada en este filtro.':'Aún no hay correspondencia registrada.'}</div>`}</div></section>
    <p class="note">"Avisar" abre un mensaje listo con el nombre del cliente para enviarlo por WhatsApp o correo. Lo que llega a nombre de alguien que no es cliente se registra igual, con su destinatario.</p></div>`;
};

/* Interesados (prospectos): consulta, cotización enviada, cliente o no continuó */
const PST = {consulta:['Pidió información','acc'],cotizacion:['Cotización enviada','warn'],convertido:['Se hizo cliente','ok'],descartado:['No continuó','']};
const CANALES = ['WhatsApp','Correo','Teléfono','Referido','Otro'];
function normProsp(p){ return Object.assign({kind:'prospecto',nombre:'',empresa:'',canal:'WhatsApp',tel:'',email:'',interes:'',planes:1,stage:'consulta',motivo:'',clientId:'',cotiz:null},p,{hist:Array.isArray(p.hist)&&p.hist.length?p.hist:[{k:p.stage||'consulta',f:TODAY_ISO}],notas:Array.isArray(p.notas)?p.notas:[]}); }
function splitRows(rows){ S.clients=rows.filter(r=>r.kind!=='prospecto').map(normClient); S.prospects=rows.filter(r=>r.kind==='prospecto').map(normProsp); }
const prospById = id => S.prospects.find(p=>p.id===id);
const pNombre = p => p.empresa||p.nombre||'(sin nombre)';
const prospLast = p => { let f=p.hist[p.hist.length-1].f; p.notas.forEach(n=>{ if(n.f>f) f=n.f; }); return f; };
const prospAbierto = p => p.stage==='consulta'||p.stage==='cotizacion';
const prospDias = p => Math.max(0,diffDays(prospLast(p),TODAY_ISO));
const prospAtras = () => S.prospects.filter(p=>prospAbierto(p) && prospDias(p)>S.set.plazo);
const pPill = p => `<span class="pill ${PST[p.stage][1]}">${PST[p.stage][0]}</span>`;
const pDaysPill = p => prospAbierto(p)?`<span class="pill ${prospDias(p)>S.set.plazo?'bad':''}" title="Días desde el último contacto">${ico('clock','style="width:12px;height:12px"')}${prospDias(p)?prospDias(p)+' d':'hoy'}</span>`:'';
V.interesados = () => {
  const f=S.ifilter||'abiertos'; const q=sinTilde(S.iq||'');
  const cnt={consulta:0,cotizacion:0,convertido:0,descartado:0}; S.prospects.forEach(p=>cnt[p.stage]++);
  let ls=S.prospects.filter(p=>f==='todos'||(f==='abiertos'?prospAbierto(p):f==='atras'?prospAbierto(p)&&prospDias(p)>S.set.plazo:p.stage===f));
  if(q) ls=ls.filter(p=>sinTilde([p.nombre,p.empresa,p.tel,p.email,p.interes].join(' ')).includes(q));
  ls.sort((a,b)=>prospAbierto(b)-prospAbierto(a)||(prospAbierto(a)?prospDias(b)-prospDias(a):prospLast(b).localeCompare(prospLast(a))));
  const ym=TODAY_ISO.slice(0,7); const conv=S.prospects.filter(p=>p.stage==='convertido'&&last(p).f.slice(0,7)===ym).length;
  const at=prospAtras().length;
  const ch=(v,l,n)=>`<button class="chip" aria-pressed="${f===v}" data-x="ifilter" data-v="${v}">${l}${n!=null?' · '+n:''}</button>`;
  return top('Interesados',`<button class="btn" data-act="export" data-what="interesados">${ico('dl')}<span class="hide-sm">Exportar</span></button><button class="btn pri" data-x="pAdd">${ico('plus')}<span class="hide-sm">Nuevo interesado</span></button>`) + `<div class="content">
    <div class="kpis"><div class="kpi"><span class="l">Pidieron información</span><span class="v">${cnt.consulta}</span><span class="n">falta enviar la cotización</span></div><div class="kpi warn"><span class="l">Cotización enviada</span><span class="v">${cnt.cotizacion}</span><span class="n">esperando respuesta</span></div><div class="kpi ${at?'bad':''}"><span class="l">Sin seguimiento</span><span class="v">${at}</span><span class="n">más de ${S.set.plazo} días sin contacto</span></div><div class="kpi ok"><span class="l">Clientes este mes</span><span class="v">${conv}</span><span class="n">${cnt.convertido} en total</span></div></div>
    <div class="toolbar"><div class="search" style="width:100%;max-width:360px">${ico('search')}<input id="q-int" type="search" placeholder="Buscar por nombre, empresa o teléfono" value="${esc(S.iq||'')}" aria-label="Buscar interesados"></div><span class="sp"></span><div class="chips">${ch('abiertos','En curso',cnt.consulta+cnt.cotizacion)}${ch('atras','Sin seguimiento',at)}${ch('consulta','Pidieron info',cnt.consulta)}${ch('cotizacion','Cotización enviada',cnt.cotizacion)}${ch('convertido','Clientes',cnt.convertido)}${ch('descartado','No continuaron',cnt.descartado)}${ch('todos','Todos',S.prospects.length)}</div></div>
    <section class="card"><div class="list">${ls.map(p=>`<div class="row wrap" data-go="interesado-${p.id}" style="cursor:pointer">${ico('person_search','style="color:var(--accent)"')}<div class="main-t"><div class="t">${esc(pNombre(p))}</div><div class="s">${p.empresa&&p.nombre?esc(p.nombre)+' · ':''}por ${esc(p.canal)}${p.interes?' · '+esc(p.interes):''}${p.cotiz?' · cotizado '+clp(p.cotiz.monto):''}</div></div><div class="r">${pPill(p)}${pDaysPill(p)}${prospAbierto(p)?waBtn(waOf(p),'',false):''}</div></div>`).join('')||`<div class="empty">${S.prospects.length?'No hay interesados en este filtro.':'Aún no hay interesados. Registra aquí a quien pide información por WhatsApp o correo, para no perder el seguimiento.'}</div>`}</div></section>
    <p class="note">Un interesado se marca "sin seguimiento" si pasan más de ${S.set.plazo} días sin contacto. Agregar una nota cuenta como seguimiento. Cuando decide contratar, "Se hizo cliente" abre el registro del cliente con sus datos ya puestos.</p></div>`;
};
V.interesado = id => {
  const p=prospById(id); if(!p) return top('Interesado no encontrado','',true)+'<div class="content"><p>Este interesado no existe o fue eliminado.</p><a class="link" href="#interesados">Volver</a></div>';
  const cl=p.clientId?byId(p.clientId):null;
  const acts = p.stage==='consulta' ? `<button class="btn pri" data-x="pCotiz" data-id="${p.id}">${ico('check')}Envié la cotización</button><button class="btn" data-x="msg" data-pid="${p.id}" data-tpl="cotiz">${ico('chat')}Escribir cotización</button><button class="btn" data-x="pConv" data-id="${p.id}">Se hizo cliente</button><button class="btn" data-x="pDesc" data-id="${p.id}">No continuó</button>`
    : p.stage==='cotizacion' ? `<button class="btn pri" data-x="pConv" data-id="${p.id}">${ico('check')}Se hizo cliente: registrarlo</button><button class="btn" data-x="msg" data-pid="${p.id}" data-tpl="seguim">${ico('chat')}Mensaje de seguimiento</button><button class="btn" data-x="pDesc" data-id="${p.id}">No continuó</button>`
    : p.stage==='convertido' ? (cl?`<a class="btn pri" href="#cliente-${cl.id}">Abrir ficha de ${esc(nombre(cl))}</a>`:'<span style="color:var(--muted)">Se registró como cliente.</span>')
    : `<span style="color:var(--muted);flex:1">Motivo: ${esc(p.motivo||'—')}</span><button class="btn" data-x="pReab" data-id="${p.id}">Reabrir</button>`;
  return top(esc(pNombre(p)),`${waBtn(waOf(p),'',true)}<button class="btn" data-x="pEdit" data-id="${p.id}">${ico('edit')}<span class="hide-sm">Editar</span></button>`,true) + `<div class="content" style="max-width:900px">
    <div class="fhead"><div style="flex:1;min-width:0"><div class="meta"><span class="pill acc">Interesado</span>${pPill(p)}${pDaysPill(p)}</div><h2 class="nm" style="margin-top:6px">${esc(pNombre(p))}</h2><div class="meta">${p.empresa&&p.nombre?'<span>'+esc(p.nombre)+'</span>':''}<span>Consultó por ${esc(p.canal)} el ${fdate(p.hist[0].f)}</span></div></div></div>
    <section class="next"><div class="top2"><span class="lbl">Siguiente paso</span></div><div class="bd"><div class="acts" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${acts}</div></div></section>
    <div class="g2">
      <section class="card"><div class="hd"><h2>Datos</h2><span class="sp"></span><button class="link" data-x="pEdit" data-id="${p.id}" style="background:none;border:0;font:inherit;cursor:pointer">Editar</button></div><div class="bd"><dl class="kv" style="margin:0">
        <dt>Nombre</dt><dd>${esc(p.nombre||'—')}</dd><dt>Empresa</dt><dd>${esc(p.empresa||'—')}</dd><dt>Teléfono / WhatsApp</dt><dd class="num">${p.tel?(waOf(p)?`<a class="link" href="${waLink(waOf(p))}" target="_blank" rel="noopener">${esc(p.tel)}</a>`:esc(p.tel)):'—'}</dd><dt>Correo</dt><dd>${p.email?`<a class="link" href="mailto:${esc(p.email)}">${esc(p.email)}</a>`:'—'}</dd>
        <dt>Qué busca</dt><dd>${esc(p.interes||'—')}${p.planes>1?' · '+p.planes+' planes':''}</dd><dt>Cotización</dt><dd>${p.cotiz?esc(p.cotiz.plan)+' · '+clp(p.cotiz.monto)+' · enviada el '+fdate(p.cotiz.f):'Aún no enviada'}</dd></dl></div></section>
      <section class="card"><div class="hd"><h2>Bitácora</h2><span class="sub">cada nota cuenta como seguimiento</span></div><div class="bd" style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap"><textarea class="inp" id="pnote-new" aria-label="Nueva nota" placeholder="Ej.: le escribí por WhatsApp; responde el lunes" style="flex:1;min-width:200px;min-height:44px"></textarea><button class="btn pri" data-x="pNote" data-id="${p.id}">Agregar nota</button></div>
        <div class="log">${p.notas.map((n,i)=>({n,i})).reverse().map(({n})=>`<div class="it"><span class="when">${fdate(n.f)}</span><span style="white-space:pre-wrap">${esc(n.t)}</span></div>`).join('')||'<div class="empty" style="padding:8px">Aún no hay notas.</div>'}</div></div></section>
    </div>
    <div><button class="btn sm danger" data-x="pDel" data-id="${p.id}">${ico('trash','style="width:14px;height:14px"')}Eliminar interesado</button></div></div>`;
};
function prospModal(p){
  const n=!p; p=p||{nombre:'',empresa:'',canal:'WhatsApp',tel:'',email:'',interes:'',planes:1};
  modal({title:n?'Nuevo interesado':'Editar interesado',desc:'Alguien que pidió información y aún no es cliente.',ok:n?'Registrar':'Guardar',
    body:`<div class="fgrid"><div class="field"><label for="m-pn">Nombre de la persona</label><input class="inp" id="m-pn" value="${esc(p.nombre)}"></div><div class="field"><label for="m-pe">Empresa</label><input class="inp" id="m-pe" value="${esc(p.empresa)}" placeholder="si la tiene"></div>
      <div class="field"><label for="m-pcn">Cómo llegó</label><select class="inp" id="m-pcn">${CANALES.map(x=>`<option ${p.canal===x?'selected':''}>${x}</option>`).join('')}</select></div><div class="field"><label for="m-pt">Teléfono / WhatsApp</label><input class="inp" id="m-pt" type="tel" value="${esc(p.tel)}" placeholder="+56 9 ..."></div>
      <div class="field"><label for="m-pm">Correo</label><input class="inp" id="m-pm" type="email" inputmode="email" value="${esc(p.email)}"></div><div class="field"><label for="m-pp">Cuántos planes</label><input class="inp" id="m-pp" type="number" inputmode="numeric" min="1" value="${p.planes||1}"></div>
      <div class="field full"><label for="m-pi">Qué busca</label><input class="inp" id="m-pi" value="${esc(p.interes)}" placeholder="Ej.: oficina virtual para constituir empresa; pregunta por plan semestral"></div>${n?dateField('m-pf','Fecha de la consulta'):''}</div>`,
    onOk:l=>{ const v=id=>l.querySelector(id).value.trim(); const d={nombre:v('#m-pn'),empresa:v('#m-pe'),canal:v('#m-pcn'),tel:v('#m-pt'),email:v('#m-pm'),planes:Math.max(1,Number(v('#m-pp'))||1),interes:v('#m-pi')};
      if(!d.nombre&&!d.empresa) return 'Escribe el nombre o la empresa.'; if(d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return 'El correo no parece válido.';
      if(n){ const f=v('#m-pf')||TODAY_ISO; const np=normProsp(Object.assign({id:uid(),createdAt:new Date().toISOString(),createdBy:S.user?S.user.email:'',hist:[{k:'consulta',f}],stage:'consulta'},d)); S.prospects.push(np); save(np); location.hash='#interesado-'+np.id; toast('Interesado registrado'); }
      else { Object.assign(p,d); save(p); render(true); toast('Datos guardados'); } }});
}
function cotizModal(p){
  const per0=(/semestr/i.test(p.interes)?'Semestral':/trimestr/i.test(p.interes)?'Trimestral':'Anual');
  const l=modal({title:'Cotización enviada',desc:esc(pNombre(p))+'. Queda en "Cotización enviada" y se avisa si pasan '+S.set.plazo+' días sin seguimiento.',ok:'Guardar',
    body:`<div class="fgrid"><div class="field"><label for="m-cp">Plan cotizado</label><select class="inp" id="m-cp">${['Anual','Semestral','Trimestral'].map(x=>`<option ${x===per0?'selected':''}>${x}</option>`).join('')}</select></div><div class="field"><label for="m-cm">Monto (CLP)</label><input class="inp" id="m-cm" type="number" inputmode="numeric" value="${montoDe(per0)*(p.planes||1)||''}"></div>${dateField('m-cf','Fecha de envío')}</div>`,
    onOk:l=>{ const f=l.querySelector('#m-cf').value||TODAY_ISO; if(f<last(p).f) return 'La fecha no puede ser anterior a la consulta ('+fdate(last(p).f)+').';
      p.cotiz={plan:l.querySelector('#m-cp').value,monto:Number(l.querySelector('#m-cm').value)||0,f}; p.hist.push({k:'cotizacion',f}); p.stage='cotizacion'; p.notas.push({f,t:'Cotización enviada: plan '+p.cotiz.plan.toLowerCase()+' por '+clp(p.cotiz.monto)+'.',by:S.user?S.user.email:''}); save(p); render(true); toast('Cotización registrada'); }});
  l.querySelector('#m-cp').addEventListener('change',e=>{ const m=montoDe(e.target.value); if(m) l.querySelector('#m-cm').value=m*(p.planes||1); });
}
function convertProsp(p){
  const per=p.cotiz?p.cotiz.plan:'Anual';
  S.prefill={pid:p.id,canal:p.canal,data:{razon:p.empresa||'',contacto:p.empresa?p.nombre:'',rep:p.empresa?'':p.nombre,tel:p.tel,email:p.email,periodo:per,monto:(p.cotiz&&p.cotiz.monto&&(p.planes||1)===1)?p.cotiz.monto:montoDe(per),obs:p.interes?'Consultó por: '+p.interes:''}};
  S.newTipo=p.empresa?'A':'B'; location.hash='#nuevo'; toast('Completa los datos y registra al cliente');
}

/* Plantillas de mensaje con los datos del cliente puestos solos */
const DEF_PLANT = [
  {id:'cambio',n:'Aviso de cambio de dirección',t:'Hola {representante}, le saludamos de OfiAmérica. Le escribimos por el servicio de oficina virtual de {cliente}: nuestra dirección cambia a {direccion}. Para mantener su domicilio tributario, le enviaremos un nuevo contrato con las mismas condiciones. ¿Nos confirma si desea continuar? Saludos cordiales, OfiAmérica.'},
  {id:'datos',n:'Pedir datos para el contrato',t:'Hola {representante}, gracias por confiar en OfiAmérica. Para redactar el contrato de {cliente} necesitamos: razón social, RUT de la empresa, actividad económica, nombre y RUT del representante legal, su dirección y comuna, estado civil y profesión u oficio, teléfono y correo. Saludos, OfiAmérica.'},
  {id:'vence',n:'Recordatorio de vencimiento',t:'Hola {representante}, le recordamos que el contrato de oficina virtual de {cliente} vence el {vence}. El valor de la renovación del plan {plan} es {monto}. ¿Desea renovar? Saludos, OfiAmérica.'},
  {id:'cotiz',n:'Cotización',t:'Hola {representante}, gracias por escribir a OfiAmérica. Nuestro servicio de oficina virtual en {direccion} incluye domicilio tributario y comercial y recepción de correspondencia. Valores (IVA incluido): plan anual {anual} y plan semestral {semestral}. Si le interesa, le explicamos los pasos para contratar. Saludos, OfiAmérica.'},
  {id:'seguim',n:'Seguimiento de cotización',t:'Hola {representante}, le escribimos de OfiAmérica para saber si pudo revisar la cotización de oficina virtual que le enviamos. Quedamos atentos a cualquier consulta. Saludos.'},
  {id:'clave',n:'Pedir cambio de clave SII',t:'Hola {representante}, ya terminamos el trámite en el SII para {cliente}. Por seguridad, le recomendamos cambiar ahora su clave tributaria, ya que la compartió con nosotros para hacer la gestión. Nosotros ya borramos los mensajes donde venía. Saludos, OfiAmérica.'},
  {id:'correo',n:'Aviso de correspondencia',t:'Hola {representante}, le avisamos que llegó correspondencia a nombre de {cliente} a nuestra dirección {direccion}. Puede retirarla o indicarnos cómo prefiere recibirla. Saludos, OfiAmérica.'},
  {id:'factura',n:'Envío de factura',t:'Hola {representante}, le enviamos la factura del servicio de oficina virtual de {cliente} ({plan}, {monto}). Muchas gracias por su pago. Saludos, OfiAmérica.'}
];
const plantillas = () => Array.isArray(S.set.plantillas)&&S.set.plantillas.length ? S.set.plantillas : DEF_PLANT;
function tplVals(x,isP){
  if(isP) return {cliente:pNombre(x),representante:x.nombre||x.empresa||'',rut:'',plan:x.cotiz?'plan '+x.cotiz.plan.toLowerCase():'',monto:x.cotiz?clp(x.cotiz.monto):'',vence:''};
  return {cliente:nombre(x),representante:x.contacto||x.rep||'',rut:x.rut||'',plan:String(x.periodo||'').toLowerCase(),monto:clp(x.monto),vence:vence(x)?fdate(vence(x)):''};
}
function fillTpl(t,x,isP){ const v=Object.assign({direccion:S.set.nuevaDir,anual:clp(montoDe('Anual')),semestral:clp(montoDe('Semestral')),hoy:fdate(TODAY_ISO)},tplVals(x,isP)); return String(t||'').replace(/\{(\w+)\}/g,(m,k)=>v[k]!=null?v[k]:m).replace(/Hola ,/g,'Hola,'); }
function msgModal(x,isP,tplId,onSent){
  const ps=plantillas(); let ti=Math.max(0,ps.findIndex(p=>p.id===tplId));
  const n=waOf(x); const em=x.email;
  const l=modal({title:'Mensaje para '+esc(isP?pNombre(x):nombre(x)),desc:'El nombre y los datos del cliente se ponen solos. Revisa el texto antes de enviarlo.',ok:'Listo',
    body:`<div class="field"><label for="m-tpl">Plantilla</label><select class="inp" id="m-tpl">${ps.map((p,i)=>`<option value="${i}" ${i===ti?'selected':''}>${esc(p.n)}</option>`).join('')}</select></div>
      <div class="field"><label for="m-msg">Texto</label><textarea class="inp" id="m-msg" style="min-height:150px"></textarea></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${n?`<a class="btn pri" id="m-wa" target="_blank" rel="noopener" href="#">${ico('chat')}Abrir en WhatsApp</a>`:'<span class="pill">Sin WhatsApp ni teléfono</span>'}${em?`<a class="btn" id="m-em" href="#">${ico('mail')}Abrir correo</a>`:''}<button type="button" class="btn" id="m-cp">${ico('copy')}Copiar</button></div>
      <label style="display:flex;gap:8px;align-items:center;font-size:13px;color:var(--muted)"><input type="checkbox" id="m-log" checked> Anotar en la bitácora que lo envié</label>`,
    onOk:l=>{ if(l.querySelector('#m-log').checked && l.dataset.sent){ const t=ps[ti]?ps[ti].n:'Mensaje'; const nt={f:TODAY_ISO,t:'Mensaje enviado por '+l.dataset.sent+': '+t+'.',by:S.user?S.user.email:''}; x.notas.push(nt); if(onSent) onSent(x); save(x); render(true); } }});
  const ta=l.querySelector('#m-msg');
  const upd=()=>{ const t=ta.value; const w=l.querySelector('#m-wa'); if(w) w.href=waLink(n,t); const e=l.querySelector('#m-em'); if(e) e.href='mailto:'+encodeURIComponent(em)+'?subject='+encodeURIComponent((ps[ti]?ps[ti].n:'OfiAmérica')+' · '+(isP?pNombre(x):nombre(x)))+'&body='+encodeURIComponent(t); };
  const load=()=>{ ta.value=fillTpl(ps[ti]?ps[ti].t:'',x,isP); upd(); };
  l.querySelector('#m-tpl').addEventListener('change',e=>{ ti=Number(e.target.value); load(); });
  ta.addEventListener('input',upd);
  const w=l.querySelector('#m-wa'); if(w) w.addEventListener('click',()=>{ l.dataset.sent='WhatsApp'; });
  const e2=l.querySelector('#m-em'); if(e2) e2.addEventListener('click',()=>{ l.dataset.sent='correo'; });
  l.querySelector('#m-cp').addEventListener('click',()=>{ const t=ta.value; (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>toast('Texto copiado')).catch(()=>{ ta.select(); try{ document.execCommand('copy'); toast('Texto copiado'); }catch(_){ toast('Selecciona el texto y cópialo'); } }); l.dataset.sent=l.dataset.sent||'mensaje copiado'; });
  load();
}

/* Pendientes de seguimiento en Inicio */
function seguimientoCard(){
  const pa=prospAtras(), pt=petAbiertas(), co=correoPend(), sf=allPagosSF(), cl=S.clients.filter(clavePend), rr=S.clients.filter(c=>c.stage==='sii_rech'||c.stage==='rech_ab'), gr=S.clients.filter(c=>!isFin(c)&&giroRiesgo(c.giro).length);
  const names = arr => arr.slice(0,4).map(c=>`<a class="link" href="#cliente-${c.id}">${esc(nombre(c))}</a>`).join(', ')+(arr.length>4?' y '+(arr.length-4)+' más':'');
  const row=(icon,color,t,s,href)=>`<div class="row wrap">${ico(icon,'style="color:'+color+'"')}<div class="main-t"><div class="t" style="white-space:normal">${t}</div><div class="s" style="white-space:normal">${s}</div></div>${href?`<div class="r"><a class="btn sm" href="${href}">Ver</a></div>`:''}</div>`;
  const rows=[
    pa.length?row('person_search','var(--bad)',pa.length+' '+(pa.length===1?'interesado':'interesados')+' sin seguimiento','Pidieron información o se les cotizó y llevan más de '+S.set.plazo+' días sin contacto: '+pa.slice(0,4).map(p=>esc(pNombre(p))).join(', ')+(pa.length>4?'…':''),'#interesados'):'',
    rr.length?row('alert','var(--bad)',rr.length+' '+(rr.length===1?'rechazo':'rechazos')+' del SII por corregir',names(rr),''):'',
    sf.length?row('receipt_long','var(--warn)',sf.length+' '+(sf.length===1?'pago':'pagos')+' sin factura','Renovaciones u otros pagos registrados sin N° de factura · '+clp(sf.reduce((a,x)=>a+x.monto,0)),'#facturacion'):'',
    co.length?row('mail','var(--warn)',co.length+' '+(co.length===1?'correspondencia por entregar':'correspondencias por entregar'),co.filter(o=>o.x.estado==='recibida').length+' por avisar al cliente','#correspondencia'):'',
    pt.length?row('gavel','var(--accent)',pt.length+' '+(pt.length===1?'petición al SII abierta':'peticiones al SII abiertas'),pt.filter(x=>x.p.estado==='recibida').length+' recibidas, '+pt.filter(x=>x.p.estado==='admitida').length+' admitidas','#peticiones'):'',
    cl.length?row('lock','var(--accent)','Recordatorio de clave SII: '+cl.length+' '+(cl.length===1?'cliente':'clientes'),'Borrar los mensajes con la clave o pedir que la cambien: '+names(cl),''):'',
    gr.length?row('alert','var(--warn)',gr.length+' '+(gr.length===1?'caso abierto':'casos abiertos')+' con giro a revisar','Actividad de ventas u otra de las palabras de Ajustes: '+names(gr),''):''
  ].filter(Boolean);
  if(!rows.length) return '';
  return `<section class="card"><div class="hd">${ico('checklist','style="color:var(--accent)"')}<h2>Seguimiento</h2><span class="sub">lo que suele quedar en el correo o en WhatsApp</span></div><div class="list">${rows.join('')}</div></section>`;
}
function pagosSFCard(){
  const sf=allPagosSF();
  return `<section class="card"><div class="hd">${ico('receipt_long','style="color:var(--warn)"')}<h2>Pagos sin factura</h2><span class="sub">renovaciones y otros pagos sin N° de factura</span></div>
    <div class="list">${sf.map(x=>`<div class="row wrap">${tchip(x.c.tipo)}<a class="main-t" href="#cliente-${x.c.id}" style="text-decoration:none;color:inherit"><div class="t">${esc(nombre(x.c))}</div><div class="s">${esc(x.concepto)} · pagado el ${fdate(x.f)} · hace ${diffDays(x.f,TODAY_ISO)} d</div></a><div class="r"><span class="num hide-sm">${clp(x.monto)}</span><button class="btn sm pri" data-x="folio" data-id="${x.c.id}" data-kind="${x.kind}" data-ki="${x.ki==null?'':x.ki}" data-ri="${x.ri==null?'':x.ri}" data-i="${x.i==null?'':x.i}">Registrar factura</button></div></div>`).join('')||'<div class="empty">Todos los pagos tienen su factura.</div>'}</div></section>`;
}
function ajustesExtra(){
  const ps=plantillas();
  return `<section class="card"><div class="hd"><h2>Giros a revisar</h2><span class="sub">aviso al registrar un cliente</span></div><div class="bd"><div class="field"><label for="set-giros">Palabras, separadas por coma</label><textarea class="inp" id="set-giros" style="min-height:60px">${esc(S.set.giros||'')}</textarea><span class="hint">Si el giro del cliente contiene alguna, el formulario y la ficha muestran "Giro a revisar".</span></div></div></section>
  <section class="card"><div class="hd"><h2>Mensajes</h2><span class="sub">plantillas para WhatsApp y correo</span><span class="sp"></span><button class="btn sm" data-x="tplAdd">${ico('plus','style="width:14px;height:14px"')}Agregar</button></div>
    <div class="bd" style="display:flex;flex-direction:column;gap:14px"><p class="note" style="margin:0">Se reemplazan solos: {cliente}, {representante}, {rut}, {plan}, {monto}, {vence}, {direccion}, {anual}, {semestral}, {hoy}.</p>
    ${ps.map((p,i)=>`<div style="display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--line);padding-top:12px"><div style="display:flex;gap:8px;align-items:center"><input class="inp" data-tpln="${i}" value="${esc(p.n)}" aria-label="Nombre de la plantilla" style="font-weight:600"><button class="btn sm ghost" data-x="tplDel" data-i="${i}" aria-label="Borrar plantilla">${ico('trash','style="width:14px;height:14px"')}</button></div><textarea class="inp" data-tplt="${i}" aria-label="Texto de la plantilla" style="min-height:84px">${esc(p.t)}</textarea></div>`).join('')}
    <div><button class="btn sm ghost" data-x="tplReset">Restaurar las plantillas originales</button></div></div></section>`;
}


/* Reporte de Estado (formato CLIENTES FOCUS) */
function estadoRow(c){
  const k=curK(c); const ven=k?kVenc(k):''; const m=k?(PM[k.periodo]||12):12;
  const ini=k?((k.renov||[]).length?addMonths(ven,-m):k.inicio):'';
  const obs=[];
  if(c.tipo==='D'){ obs.push((c.baja?c.baja.t:'Baja')+(c.baja&&c.baja.f?' el '+fdate(c.baja.f):'')+(c.baja&&c.baja.m?': '+c.baja.m:'')); }
  else if(isFin(c)){ obs.push(c.factura?'Factura N° '+c.factura.num:stLabel(c.stage)); }
  else { const a=(ACTIONS[c.stage]?ACTIONS[c.stage](c):[])[0]; obs.push('Etapa: '+stLabel(c.stage)+(isLate(c)?' (atrasado, '+daysIn(c)+' días)':'')); if(a) obs.push('Próximo paso: '+a.l); }
  const rOpen=(c.rechazos||[]).filter(r=>!r.fReint).pop(); if(rOpen) obs.push('SII rechazó el '+fdate(rOpen.f)+': '+rOpen.causa.toLowerCase());
  (c.peticiones||[]).filter(p=>p.estado!=='cerrada').forEach(p=>obs.push('Petición SII '+(p.folio?p.folio+' ':'')+PET_EST[p.estado][0].toLowerCase()));
  pagosSinFactura(c).forEach(x=>obs.push('Pago sin factura: '+clp(x.monto)));
  if(c.contacto) obs.push('Contacto: '+c.contacto); if(c.intermediario) obs.push('Vía '+c.intermediario);
  if(c.obs) obs.push(c.obs);
  return {razon:nombre(c),rut:c.rut,rep:c.rep,repRut:c.repRut,tel:c.tel||c.wa,email:c.email,desde:c.clienteDesde||'',inicio:ini,meses:m,duracion:k?k.periodo:(c.periodo||''),vence:ven,susp:!!(k&&kStat(k)==='susp'),
    tipoTramite:TIPO[c.tipo],estado:c.tipo==='D'?'Dado de baja':isFin(c)?'Completado':'Pendiente',obs:obs.join(' · ')};
}
async function exportEstado(){
  toast('Preparando el Reporte de Estado…');
  const [{default:ExcelJS},{buildReporteEstado}] = await Promise.all([import('exceljs'),import('./reporteEstado.js')]);
  const est={Pendiente:0,Completado:1,'Dado de baja':2};
  const rows=S.clients.map(estadoRow).sort((a,b)=>est[a.estado]-est[b.estado]||a.razon.localeCompare(b.razon));
  const buf=await buildReporteEstado(ExcelJS,rows,TODAY_ISO,S.set.anticipo||30);
  deliver(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'Reporte de Estado '+TODAY_ISO.split('-').reverse().join('-')+'.xlsx');
}

/* Excel: hojas nuevas */
function exportExtras(add){
  add('Peticiones SII', petList().map(({c,p})=>({'Cliente':nombre(c),'RUT':c.rut,'Materia':p.materia,'Folio':p.folio,'Fecha ingreso':p.f,'Estado':PET_EST[p.estado]?PET_EST[p.estado][0]:p.estado,'Desde':petDesde(p),'Nota':p.nota||''})));
  add('Correspondencia', corList().map(({c,x})=>({'Cliente':c?nombre(c):(x.dest||''),'Registrado':c?'Sí':'No','Llegó':x.f,'Tipo':x.tipo,'Remitente':x.remitente,'Descripción':x.desc,'Estado':COR_EST[x.estado][0],'Avisado':x.fAviso||'','Entregada':x.fEntrega||''})));
  const rs=[]; S.clients.forEach(c=>(c.rechazos||[]).forEach(r=>rs.push({'Cliente':nombre(c),'RUT':c.rut,'Tipo de cliente':TIPO[c.tipo],'Fecha':r.f,'Causa':r.causa,'Motivo':r.motivo,'Reintento':r.fReint||''}))); add('Rechazos SII', rs);
  add('Interesados', S.prospects.map(prospRow));
}
const prospRow = p => ({'Nombre':p.nombre,'Empresa':p.empresa,'Canal':p.canal,'Teléfono':p.tel,'Correo':p.email,'Qué busca':p.interes,'Planes':p.planes,'Estado':PST[p.stage][0],'Consulta':p.hist[0].f,'Último contacto':prospLast(p),'Plan cotizado':p.cotiz?p.cotiz.plan:'','Monto cotizado':p.cotiz?p.cotiz.monto:'','Fecha cotización':p.cotiz?p.cotiz.f:'','Motivo':p.motivo||''});

/* Eventos de esta sección (data-x) */
document.addEventListener('click',e=>{
  if(e.target.closest('.layer')){ const b=e.target.closest('[data-x="petDel"]'); if(b){ const c=byId(b.dataset.id), i=Number(b.dataset.i); if(c&&c.peticiones[i]){ c.peticiones.splice(i,1); note(c,TODAY_ISO,'Se borró una petición al SII.'); save(c); closeLayers(); render(true); toast('Petición borrada'); } } return; }
  const b=e.target.closest('[data-x]'); if(!b) return;
  const x=b.dataset.x; const c=b.dataset.id?byId(b.dataset.id):null; const p=b.dataset.id?prospById(b.dataset.id):null; const i=b.dataset.i!==undefined&&b.dataset.i!==''?Number(b.dataset.i):null;
  e.preventDefault();
  if(x==='msg'){ if(b.dataset.pid){ const pp=prospById(b.dataset.pid); if(pp) msgModal(pp,true,b.dataset.tpl); } else if(c){ const tp=b.dataset.tpl||(c.stage==='por_contactar'||c.stage==='contactado'?'cambio':c.stage==='sol_datos'?'datos':porVencer(c)?'vence':''); msgModal(c,false,tp,b.dataset.tpl==='clave'?(cc=>{ if(!cc.claveAviso) cc.claveAviso=TODAY_ISO; }):null); } }
  else if(x==='pfilter'){ S.pfilter=b.dataset.v; render(true); }
  else if(x==='cofilter'){ S.cofilter=b.dataset.v; render(true); }
  else if(x==='ifilter'){ S.ifilter=b.dataset.v; render(true); }
  else if(x==='petAdd'){ petModal(c,null); }
  else if(x==='petEdit' && c){ petModal(c,i); }
  else if(x==='petNext' && c){ const pt=c.peticiones[i]; const nx=pt&&PET_NEXT[pt.estado]; if(!nx) return; pt.estado=nx; pt.hist=(pt.hist||[]).concat([{e:nx,f:TODAY_ISO}]); note(c,TODAY_ISO,'Petición al SII '+(pt.folio?pt.folio+' ':'')+'quedó '+PET_EST[nx][0].toLowerCase()+'.'); save(c); render(true); toast('Petición '+PET_EST[nx][0].toLowerCase()); }
  else if(x==='corAdd'){ correoModal(c); }
  else if(x==='corMore'){ S.corMore=b.dataset.id; render(true); }
  else if(x==='corAviso' && c){ const it=c.correo[i]; if(!it) return; msgModal(c,false,'correo',cc=>{ it.estado='avisada'; it.fAviso=TODAY_ISO; }); }
  else if(x==='corEntr'){ const it=c?c.correo[i]:(S.set.correoSueltos||[])[i]; if(!it) return; it.estado='entregada'; it.fEntrega=TODAY_ISO; if(c){ note(c,TODAY_ISO,'Entregada '+String(it.tipo||'correspondencia').toLowerCase()+(it.remitente?' de '+it.remitente:'')+'.'); save(c); } else saveSettings(); render(true); toast('Marcada como entregada'); }
  else if(x==='corDel'){ confirmModal('Borrar registro','Se borra este registro de correspondencia.','Borrar',()=>{ if(c){ c.correo.splice(i,1); save(c); } else { S.set.correoSueltos.splice(i,1); saveSettings(); } render(true); toast('Registro borrado'); }); }
  else if(x==='rech' && c){ rechazoModal(c); }
  else if(x==='rechReint' && c){ const r=c.rechazos[i]; if(!r) return; r.fReint=TODAY_ISO; note(c,TODAY_ISO,'Reintento ante el SII tras el rechazo del '+fdate(r.f)+'.'); save(c); render(true); toast('Reintento registrado'); }
  else if(x==='rechDel' && c){ confirmModal('Borrar rechazo','Se quita este rechazo de la lista (la nota en la bitácora se mantiene).','Borrar',()=>{ c.rechazos.splice(i,1); save(c); render(true); }); }
  else if(x==='claveRec' && c){ c.claveF=TODAY_ISO; note(c,TODAY_ISO,'Clave SII recibida (no se guarda en el sistema).'); save(c); render(true); toast('Clave marcada como recibida'); }
  else if(x==='claveBorr' && c){ c.claveBorrada=c.claveBorrada?'':TODAY_ISO; if(c.claveBorrada) note(c,TODAY_ISO,'Borré los mensajes con la clave SII.'); save(c); render(true); }
  else if(x==='claveAv' && c){ c.claveAviso=c.claveAviso?'':TODAY_ISO; if(c.claveAviso) note(c,TODAY_ISO,'Le pedí al cliente que cambie su clave SII.'); save(c); render(true); }
  else if(x==='folio' && c){ const d=b.dataset; const o={kind:d.kind,ki:d.ki===''?null:Number(d.ki),ri:d.ri===''?null:Number(d.ri),i:d.i===''?null:Number(d.i)}; const it=pagosSinFactura(c).find(y=>y.kind===o.kind&&(o.kind==='renov'?y.ki===o.ki&&y.ri===o.ri:y.i===o.i)); if(it) folioModal(c,it); }
  else if(x==='pAdd'){ prospModal(null); }
  else if(x==='pEdit' && p){ prospModal(p); }
  else if(x==='pCotiz' && p){ cotizModal(p); }
  else if(x==='pConv' && p){ convertProsp(p); }
  else if(x==='pDesc' && p){ modal({title:'No continuó',desc:esc(pNombre(p)),ok:'Guardar',danger:true,body:`<div class="field"><label for="m-pdm">Motivo</label><input class="inp" id="m-pdm" placeholder="Ej.: eligió otra oficina; no respondió"></div>`,onOk:l=>{ const m=l.querySelector('#m-pdm').value.trim(); p.motivo=m; p.hist.push({k:'descartado',f:TODAY_ISO}); p.stage='descartado'; p.notas.push({f:TODAY_ISO,t:'No continuó'+(m?': '+m:'')+'.',by:S.user?S.user.email:''}); save(p); render(true); toast('Marcado como "no continuó"'); }}); }
  else if(x==='pReab' && p){ const k=p.cotiz?'cotizacion':'consulta'; p.hist.push({k,f:TODAY_ISO}); p.stage=k; p.motivo=''; save(p); render(true); toast('Reabierto'); }
  else if(x==='pNote' && p){ const t=document.getElementById('pnote-new'); const v=t.value.trim(); if(!v){ t.focus(); return; } p.notas.push({f:TODAY_ISO,t:v,by:S.user?S.user.email:''}); save(p); render(true); toast('Nota agregada'); }
  else if(x==='pDel' && p){ confirmModal('Eliminar interesado','Se borrará <b>'+esc(pNombre(p))+'</b> con sus notas.','Eliminar',()=>{ S.prospects=S.prospects.filter(y=>y.id!==p.id); api.deleteClient(p.id); location.hash='#interesados'; toast('Interesado eliminado'); }); }
  else if(x==='tplAdd'){ S.set.plantillas=plantillas().concat([{id:uid(),n:'Nueva plantilla',t:'Hola {representante}, '}]); saveSettings(); render(true); }
  else if(x==='tplDel'){ const ps=plantillas().slice(); ps.splice(i,1); S.set.plantillas=ps.length?ps:null; saveSettings(); render(true); toast('Plantilla borrada'); }
  else if(x==='tplReset'){ confirmModal('Restaurar plantillas','Se reemplazan tus plantillas por las originales.','Restaurar',()=>{ S.set.plantillas=null; saveSettings(); render(true); toast('Plantillas restauradas'); }); }
});
document.addEventListener('change',e=>{
  const t=e.target; if(t.closest('.layer')) return;
  if(t.id==='set-giros'){ S.set.giros=t.value; saveSettings(); toast('Giros a revisar guardados'); }
  if(t.dataset.tpln!==undefined||t.dataset.tplt!==undefined){ const ps=JSON.parse(JSON.stringify(plantillas())); const i=Number(t.dataset.tpln!==undefined?t.dataset.tpln:t.dataset.tplt); if(!ps[i]) return; if(t.dataset.tpln!==undefined) ps[i].n=t.value.trim()||ps[i].n; else ps[i].t=t.value; S.set.plantillas=ps; saveSettings(); toast('Plantilla guardada'); }
});
let xTimer;
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.id==='f-giro'){ const w=document.getElementById('giro-warn'); if(w) w.innerHTML=giroWarn(t.value); }
  if(t.id==='q-pet'||t.id==='q-int'){ clearTimeout(xTimer); xTimer=setTimeout(()=>{ const pos=t.selectionStart; if(t.id==='q-pet') S.pq=t.value; else S.iq=t.value; render(true); const n=document.getElementById(t.id); if(n){ n.focus(); try{ n.setSelectionRange(pos,pos); }catch(_){} } },180); }
});

/* ---------- Marco ---------- */
function top(title, actions='', back=false){
  return `<header class="top">${back?`<button class="back" data-act="back" aria-label="Volver">${ico('back')}</button>`:''}<h1>${title}</h1><span class="sp"></span>
    ${syncPill()}${!back?`<div class="search">${ico('search')}<input id="gsearch" type="search" placeholder="Buscar cliente, empresa o RUT" aria-label="Buscar cliente"></div>`:''}${actions}</header>`;
}
const syncPill = () => { const n=pendingCount(); return n?`<button class="pill warn" data-act="flush" title="Cambios guardados en este equipo, pendientes de enviar">${ico('cloud','style="width:14px;height:14px"')}${n} sin enviar</button>`:''; };
function shell(view, inner){
  const at=atrasados().length, sf=sinFacturar().length;
  const navKey = view==='cliente'||view==='editar'||view==='nuevo'?'clientes':view==='interesado'?'interesados':view;
  const a=(k,i,l,ct)=>`<a href="#${k}" class="${navKey===k?'on':''}">${ico(i)}<span>${l}</span>${ct?`<span class="ct">${ct}</span>`:''}</a>`;
  const morekeys=['facturacion','contratos','reporte','ajustes','mas','interesados','interesado','peticiones','correspondencia'];
  const paAlert=S.clients.filter(c=>cStat(c)==='pa'&&paDias(curK(c))>S.set.plazo).length;
  return `<div class="shell"><aside class="side"><div class="brand">${LOGO}<div><div class="w">OfiAmérica</div><div class="s">Gestión de clientes</div></div></div>
    <a class="btn pri" href="#nuevo" style="margin:0 4px 10px">${ico('plus')}Nuevo cliente</a>
    <nav class="nav">${a('inicio','home','Inicio',at)}${a('tablero','board','Tablero')}${a('clientes','users','Clientes')}${a('cambio','move','Cambio de dirección')}${a('facturacion','invoice','Facturación',sf)}${a('contratos','cal','Contratos',paAlert)}${a('reporte','report','Reporte mensual')}<div class="sec">Seguimiento</div>${a('interesados','person_search','Interesados',prospAtras().length)}${a('peticiones','gavel','Peticiones al SII',petAbiertas().length)}${a('correspondencia','mail','Correspondencia',correoPend().length)}
    <div class="sec">Herramientas</div>${a('ajustes','gear','Ajustes')}</nav>
    <div class="me"><span class="avatar">${esc(initials())}</span><div style="min-width:0;flex:1"><div style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis">${esc(me())}</div><div style="font-size:11.5px;color:var(--muted);overflow:hidden;text-overflow:ellipsis">${esc(S.user?S.user.email:'')}</div></div><button class="btn ghost sm" data-act="logout" title="Cerrar sesión" aria-label="Cerrar sesión" style="padding:0 8px">${ico('out')}</button></div></aside>
  <main class="main" id="main">${inner}</main>
  ${view!=='nuevo'&&view!=='editar'?`<a class="fab" href="#nuevo" aria-label="Nuevo cliente">${ico('plus')}</a>`:''}
  <nav class="bnav">${[['inicio','home','Inicio',at],['tablero','board','Tablero'],['clientes','users','Clientes'],['cambio','move','Cambio'],['mas','more','Más',sf]].map(([k,i,l,ct])=>`<a href="#${k}" class="${navKey===k||(k==='mas'&&morekeys.includes(navKey))?'on':''}">${ico(i)}<span>${l}</span>${ct?`<span class="dot">${ct}</span>`:''}</a>`).join('')}</nav></div>`;
}

/* ---------- Router ---------- */
const app=document.getElementById('app');
let prevHash='';
let authMode='login';
function render(keepScroll){
  refreshToday();
  if(!S.user){ app.innerHTML=loginView(authMode); return; }
  if(authMode==='newpass'){ app.innerHTML=loginView('newpass'); return; }
  if(!S.loaded){ app.innerHTML=`<div class="login"><div class="box" style="align-items:center;text-align:center">${LOGO}<p style="color:var(--muted)">${S.loadErr?esc(S.loadErr):'Cargando datos…'}</p>${S.loadErr?'<button class="btn pri" data-act="retry">Reintentar</button><button class="link" data-act="logout">Cerrar sesión</button>':''}</div></div>`; return; }
  const h=(location.hash||'#inicio').slice(1);
  let m, html, view;
  const scroll = keepScroll && document.getElementById('main') ? document.getElementById('main').scrollTop : 0;
  if((m=h.match(/^cliente-([\w-]+)$/))){ view='cliente'; html=V.cliente(m[1]); }
  else if((m=h.match(/^editar-([\w-]+)$/))){ view='editar'; html=V.editar(m[1]); }
  else if((m=h.match(/^interesado-([\w-]+)$/))){ view='interesado'; html=V.interesado(m[1]); }
  else if((m=h.match(/^contratos-(porv|pa|venc|vig|susp)$/))){ view='contratos'; if(prevHash!==h) S.kfilter=m[1]; html=V.contratos(); }
  else if(h==='contratos'){ view='contratos'; if(prevHash!==h&&!keepScroll) S.kfilter=''; html=V.contratos(); }
  else if(h==='tablero-atrasados'){ view='tablero'; if(prevHash!==h) S.boardFilter='late'; html=V.tablero(true); }
  else if(V[h]){ view=h; if(h==='tablero'&&prevHash!==h&&prevHash!=='tablero-atrasados'&&!keepScroll) S.boardFilter='all'; html=V[h](); }
  else { view='inicio'; html=V.inicio(); }
  app.innerHTML=shell(view, html); limitDates(app);
  const mn=document.getElementById('main'); if(mn) mn.scrollTop=scroll;
  prevHash=h; S.stale=false;
}
window.addEventListener('hashchange',()=>{ if(/access_token|error_description/.test(location.hash)) return; if(location.hash!=='#nuevo') S.prefill=null; S.editDate=null; S.obsEdit=null; S.advDate=null; S.editTipo=null; closeLayers(); render(false); });

/* ---------- Modales y avisos ---------- */
const closeLayers = () => document.querySelectorAll('.layer').forEach(l=>l.remove());
function toast(msg){ document.querySelectorAll('.toast').forEach(x=>x.remove()); const t=document.createElement('div'); t.className='toast'; t.setAttribute('role','status'); t.textContent=msg; document.body.appendChild(t); setTimeout(()=>t.remove(),3200); }
function modal({title,desc,body,ok,onOk,danger}){
  const l=document.createElement('div'); l.className='layer';
  l.innerHTML=`<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mdl-t"><div class="hd"><h3 id="mdl-t">${title}</h3>${desc?`<p>${desc}</p>`:''}</div><div class="bd">${body||''}<div id="mdl-err" role="alert" style="color:var(--bad);font-size:12.5px"></div></div><div class="ft"><button class="btn" data-m="cancel">Cancelar</button><button class="btn ${danger?'danger':'pri'}" data-m="ok">${ok||'Guardar'}</button></div></div>`;
  document.body.appendChild(l); limitDates(l);
  const close=()=>{ l.remove(); if(S.stale) render(true); };
  l.addEventListener('click',e=>{ if(e.target===l||e.target.closest('[data-m="cancel"]')) close(); else if(e.target.closest('[data-m="ok"]')){ const err=badDates(l)||onOk(l); if(err){ l.querySelector('#mdl-err').textContent=err; } else close(); } });
  const f=l.querySelector('input:not([type=date]),textarea,select'); if(f && matchMedia('(pointer:fine)').matches) f.focus();
  return l;
}
const dateField = (id,label,val) => `<div class="field"><label for="${id}">${label}</label><input class="inp" type="date" id="${id}" value="${val||TODAY_ISO}"></div>`;

function advance(c, a, dateStr, extra){
  const d=dateStr||TODAY_ISO;
  if(d<last(c).f) return 'La fecha no puede ser anterior al paso anterior ('+fdate(last(c).f)+').';
  const prevSt=c.stage;
  c.hist.push({k:a.to,f:d}); c.stage=a.to;
  if((prevSt==='sii_rech'||prevSt==='rech_ab') && Array.isArray(c.rechazos)){ const r=c.rechazos.filter(x=>!x.fReint).pop(); if(r) r.fReint=d; }
  if(extra) extra(c,d);
  save(c); S.advDate=null;
  render(true); toast('Listo: '+(a.to==='baja'?'baja registrada':stLabel(a.to).toLowerCase()));
}
function doAction(c,a,d){
  d=d||(document.getElementById('adv-date')||{}).value||TODAY_ISO;
  if(!okDate(d)){ toast(DATE_MSG); return; }
  if(d<last(c).f){ toast('La fecha no puede ser anterior al paso anterior ('+fdate(last(c).f)+').'); return; }
  if(a.modal==='rut'){
    modal({title:'La empresa ya existe',desc:'Ingresa los datos de la empresa constituida para seguir con el contrato.',ok:'Guardar y seguir',
      body:`<div class="field"><label for="m-razon">Razón social</label><input class="inp" id="m-razon" value="${esc(String(c.razon).startsWith('Por constituir')?'':c.razon)}"></div><div class="field"><label for="m-rut">RUT de la empresa</label><input class="inp mono" id="m-rut" placeholder="76.123.456-7"></div>`,
      onOk:l=>{ const r=normRut(l.querySelector('#m-rut').value); if(!r) return 'El RUT no es válido. Revisa los números y el dígito verificador (por ejemplo 76.123.456-7).';
        const dup=S.clients.find(x=>x.id!==c.id&&rutKey(x.rut)===rutKey(r)); if(dup) return 'Ya existe un cliente con ese RUT: '+nombre(dup)+'.';
        const rz=l.querySelector('#m-razon').value.trim(); if(!rz) return 'Escribe la razón social.';
        return advance(c,a,d,cc=>{ cc.rut=r; cc.razon=rz; note(cc,d,'Empresa constituida ('+r+'). Envié el correo pidiendo los datos del contrato.'); }); }});
    return;
  }
  if(a.modal==='factura'){ facturaModal(c,d); return; }
  if(a.modal==='rech'){
    const ab=a.to==='rech_ab';
    modal({title:ab?'El SII rechazó la acreditación':'El SII rechazó la solicitud',desc:esc(nombre(c))+'. El motivo queda en la bitácora y en "Rechazos del SII" para corregirlo.',ok:'Registrar rechazo',danger:true,
      body:`<div class="field"><label for="m-rm">Motivo del rechazo</label><textarea class="inp" id="m-rm" placeholder="${ab?'Ej.: no pudo validar la firma electrónica (FirmaYa); pide firma avanzada o ante notario':'Ej.: falta firma del representante en el contrato'}"></textarea></div><div class="field"><label for="m-rc">Causa</label><select class="inp" id="m-rc">${RECH_CAUSAS.map(x=>`<option>${x}</option>`).join('')}</select></div>`,
      onOk:l=>{ const m=l.querySelector('#m-rm').value.trim(); if(!m) return 'Escribe el motivo del rechazo.'; const causa=l.querySelector('#m-rc').value; return advance(c,a,d,cc=>{ cc.rechazos.push({id:uid(),f:d,causa,motivo:m,fReint:''}); note(cc,d,(ab?'El SII rechazó la acreditación del domicilio':'El SII rechazó la solicitud de cambio de domicilio')+' ('+causa.toLowerCase()+'): '+m); }); }});
    return;
  }
  if(a.modal==='baja'){ bajaModal(c,a.bt,d); return; }
  if(a.modal==='clave'){
    modal({title:'Clave recibida',desc:'Solo se marca que la recibiste. La clave no se escribe ni se guarda en el sistema.',ok:'Marcar como recibida',body:`<div class="lock">${ico('lock')}<span>Usa la clave directamente en el sitio del SII y no la anotes en la bitácora.</span></div>`,onOk:()=>advance(c,a,d,cc=>{cc.clave=true;})});
    return;
  }
  const err=advance(c,a,d); if(err) toast(err);
}
function facturaModal(c,d){
  d=d||TODAY_ISO; if(d<last(c).f) d=TODAY_ISO;
  modal({title:'Registrar factura',desc:esc(nombre(c))+(c.stage==='firma_doc'?' · documentación enviada el ':' · dirección aprobada el ')+fdate(last(c).f),ok:'Registrar y cerrar caso',
    body:`<div class="fgrid"><div class="field"><label for="m-num">N° de factura</label><input class="inp mono" id="m-num" inputmode="numeric"></div>${dateField('m-fecha','Fecha',d)}<div class="field full"><label for="m-monto">Monto (CLP)</label><input class="inp" type="number" inputmode="numeric" id="m-monto" value="${Number(c.monto)||montoDe(c.periodo)||''}"></div></div><span class="hint" style="font-size:12px;color:var(--faint)">${curK(c)&&curK(c).manual?'El contrato mantiene su fecha de inicio ('+fdate(curK(c).inicio)+').':'La fecha de la factura marca el inicio del contrato y calcula su vencimiento.'}</span>`,
    onOk:l=>{ const num=l.querySelector('#m-num').value.trim(), f=l.querySelector('#m-fecha').value, mo=Number(l.querySelector('#m-monto').value)||0; if(!num) return 'Falta el número de factura.'; if(!f) return 'Falta la fecha.';
      return advance(c,{to:'facturado'},f,cc=>{ cc.factura={num,f,monto:mo}; const k0=curK(cc); if(k0&&k0.manual&&!k0.folio){ k0.folio=num; k0.monto=mo; } else cc.contratos.push({inicio:f,periodo:cc.periodo||'Anual',renov:[],pa:null,folio:num,monto:mo}); }); }});
}
function bajaModal(c,bt,d){
  d=d||TODAY_ISO; if(d<last(c).f) d=TODAY_ISO;
  modal({title:bt,desc:esc(nombre(c))+' queda dado de baja y cuenta en el reporte mensual.',ok:'Registrar baja',danger:true,
    body:`<div class="field"><label for="m-mot">Motivo</label><textarea class="inp" id="m-mot" placeholder="Ej.: se cambia a otra oficina virtual"></textarea></div>${dateField('m-bf','Fecha',d)}`,
    onOk:l=>{ const m=l.querySelector('#m-mot').value.trim(); const f=l.querySelector('#m-bf').value; if(!m) return 'Escribe el motivo para tenerlo en el reporte.'; if(!f) return 'Falta la fecha.';
      if(f<last(c).f) return 'La fecha no puede ser anterior al paso anterior ('+fdate(last(c).f)+').';
      if(c.stage==='por_contactar'){ c.hist.push({k:'contactado',f}); }
      return advance(c,{to:'baja'},f,cc=>{ cc.tipoAntes=cc.tipo; cc.tipo='D'; cc.baja={t:bt,m,f}; }); }});
}
function renovarModal(c,k){
  const calc=(f,per)=>{ const v=kVenc(k); const base = v>=f ? v : f; return addMonths(base, PM[per]); };
  const l=modal({title:'Renovar contrato',desc:esc(nombre(c))+' · vence el '+fdate(kVenc(k)),ok:'Registrar renovación',
    body:`<div class="fgrid">${dateField('m-rf','Fecha de renovación')}<div class="field"><label for="m-rp">Duración</label><select class="inp" id="m-rp">${['Anual','Semestral','Trimestral'].map(p=>`<option ${p===k.periodo?'selected':''}>${p}</option>`).join('')}</select></div>
      <div class="field"><label for="m-rfo">N° de factura</label><input class="inp mono" id="m-rfo" inputmode="numeric" placeholder="opcional"></div><div class="field"><label for="m-rm">Monto (CLP)</label><input class="inp" type="number" inputmode="numeric" id="m-rm" value="${montoDe(k.periodo)||''}"></div>
      ${anexosList(c).length<MAX_ANEXOS?`<div class="field full"><label for="m-ran">Fecha del anexo ${anexosOf(c).findIndex(x=>!x)+1} (opcional)</label><input class="inp" type="date" id="m-ran" value="${TODAY_ISO}"><span class="hint">Se guarda como el anexo ${anexosOf(c).findIndex(x=>!x)+1} de ${MAX_ANEXOS}. Déjala vacía si no hubo anexo.</span></div>`:`<div class="note full">Este cliente ya tiene sus ${MAX_ANEXOS} anexos registrados.</div>`}</div>
      <div class="note" id="m-rv">Nuevo vencimiento: <b>${fdate(calc(TODAY_ISO,k.periodo))}</b>. Se suma desde el vencimiento actual, o desde la fecha de renovación si ya venció.</div>`,
    onOk:l=>{ const f=l.querySelector('#m-rf').value, per=l.querySelector('#m-rp').value; if(!f) return 'Falta la fecha.';
      const folio=l.querySelector('#m-rfo').value.trim(), monto=Number(l.querySelector('#m-rm').value)||0; const nv=calc(f,per);
      const anEl=l.querySelector('#m-ran'); const an=anEl?anEl.value:''; if(an && !okDate(an)) return DATE_MSG;
      let anN=null; if(an){ const a=anexosOf(c); const i=a.findIndex(x=>!x); if(i>=0){ a[i]=an; c.anexos=a; c.fAnexo=a[0]; anN=i+1; } }
      k.renov.push(Object.assign({f,venc:nv,folio,monto},anN?{anexo:anN}:{})); k.periodo=per; k.pa=null; note(c,f,'Contrato renovado ('+per.toLowerCase()+') hasta el '+fdate(nv)+(folio?'. Factura N° '+folio:'')+(anN?'. Anexo '+anN+' del '+fdate(an):'')+'.');
      save(c); render(true); toast('Renovado hasta el '+fdate(nv)); }});
  const upd=()=>{ const f=l.querySelector('#m-rf').value||TODAY_ISO, per=l.querySelector('#m-rp').value; l.querySelector('#m-rv b').textContent=fdate(calc(f,per)); const m=l.querySelector('#m-rm'); if(montoDe(per)) m.value=montoDe(per); };
  l.querySelector('#m-rf').addEventListener('change',upd); l.querySelector('#m-rp').addEventListener('change',upd);
}
function paModal(c,step){
  const k=curK(c); if(!k) return;
  if(step==='pend') modal({title:'Iniciar Petición Administrativa',desc:esc(nombre(c))+' no renovó. El contrato venció el '+fdate(kVenc(k))+'.',ok:'Marcar PA pendiente',
    body:`${dateField('m-pf','Fecha')}<div class="note">Queda en "PA pendiente". Si pasan más de ${S.set.plazo} días sin enviarla al SII, aparece como alerta en Inicio.</div>`,
    onOk:l=>{ const f=l.querySelector('#m-pf').value; if(!f) return 'Falta la fecha.'; k.pa={pend:f}; note(c,f,'Petición Administrativa pendiente (contrato vencido sin renovar).'); save(c); render(true); toast('PA pendiente desde el '+fdate(f)); }});
  else modal({title:'PA enviada al SII',desc:esc(nombre(c))+' · pendiente desde el '+fdate(k.pa.pend),ok:'Registrar envío',
    body:`${dateField('m-pe','Fecha de envío')}<div class="field"><label for="m-pefo">Folio de la petición en el SII</label><input class="inp mono" id="m-pefo" placeholder="opcional, puedes agregarlo después"></div><div class="note">Queda también en "Peticiones al SII" como recibida. El contrato queda <b>suspendido</b> y el cliente queda dado de baja, fuera del proceso de cambio de dirección.</div>`,
    onOk:l=>{ const f=l.querySelector('#m-pe').value; if(!f) return 'Falta la fecha.'; if(f<k.pa.pend) return 'No puede ser anterior a la fecha en que quedó pendiente.';
      k.pa.env=f; c.susp=true; const pfo=l.querySelector('#m-pefo').value.trim(); c.peticiones.push({id:uid(),f,folio:pfo,materia:PET_MAT[0],estado:'recibida',hist:[{e:'recibida',f}],nota:'Contrato vencido sin renovar.'}); note(c,f,'Petición Administrativa enviada al SII'+(pfo?' (folio '+pfo+')':'')+'.');
      if(c.tipo!=='D'){ c.tipoAntes=c.tipo; c.tipo='D'; c.baja={t:'No renueva',m:'Contrato vencido sin renovar. Petición Administrativa enviada al SII.',f}; c.hist.push({k:'baja',f:f<last(c).f?last(c).f:f}); c.stage='baja'; }
      save(c); render(true); toast('PA enviada: contrato suspendido'); }});
}
function quickModal(c){
  const acts=ACTIONS[c.stage]?ACTIONS[c.stage](c):[];
  const l=modal({title:'Avanzar · '+esc(nombre(c)),desc:'Etapa actual: '+esc(stLabel(c.stage))+' · '+daysIn(c)+' días',ok:'Ver ficha completa',
    body:`<div style="display:flex;flex-direction:column;gap:8px">${acts.map((a,i)=>`<button class="btn ${a.sec?'':'pri'}" data-qi="${i}" style="justify-content:flex-start;white-space:normal;text-align:left;padding-block:8px">${a.sec?'':ico('check')}${esc(a.l)}</button>`).join('')}</div>
      ${dateField('q-date','Fecha del paso')}
      <div class="field"><label for="q-note">Nota para la bitácora (opcional)</label><textarea class="inp" id="q-note" style="min-height:44px" placeholder="Ej.: me respondió por WhatsApp"></textarea></div>`,
    onOk:()=>{ location.hash='#cliente-'+c.id; }});
  l.querySelectorAll('[data-qi]').forEach(b=>b.addEventListener('click',()=>{ const a=acts[Number(b.dataset.qi)]; const nt=l.querySelector('#q-note').value.trim(); const d=l.querySelector('#q-date').value||TODAY_ISO;
    if(d<last(c).f){ l.querySelector('#mdl-err').textContent='La fecha no puede ser anterior al paso anterior ('+fdate(last(c).f)+').'; return; }
    if(nt) note(c,d,nt); l.remove(); doAction(c,a,d); if(nt && a.modal) save(c); }));
}
function addKModal(c){
  modal({title:'Agregar contrato',desc:esc(nombre(c))+'. Por ejemplo, el contrato vigente de un cliente existente, o un contrato nuevo tras uno suspendido.',ok:'Agregar contrato',
    body:`<div class="fgrid">${dateField('m-ki','Inicio')}<div class="field"><label for="m-kp">Duración</label><select class="inp" id="m-kp">${['Anual','Semestral','Trimestral'].map(p=>`<option ${p===c.periodo?'selected':''}>${p}</option>`).join('')}</select></div>
      <div class="field"><label for="m-kf">N° de factura</label><input class="inp mono" id="m-kf" inputmode="numeric" placeholder="opcional"></div><div class="field"><label for="m-km">Monto (CLP)</label><input class="inp" type="number" inputmode="numeric" id="m-km" value="${Number(c.monto)||''}"></div></div>`,
    onOk:l=>{ const i=l.querySelector('#m-ki').value; if(!i) return 'Falta la fecha de inicio.'; const per=l.querySelector('#m-kp').value;
      c.contratos.push({inicio:i,periodo:per,renov:[],pa:null,folio:l.querySelector('#m-kf').value.trim(),monto:Number(l.querySelector('#m-km').value)||0});
      if(c.susp){ c.susp=false; } note(c,i,'Contrato '+per.toLowerCase()+' agregado desde el '+fdate(i)+'.'); save(c); render(true); toast('Contrato agregado'); }});
}
function pagoModal(c){
  modal({title:'Registrar otro pago',desc:esc(nombre(c))+'. Para la renovación del contrato usa "Registrar pago de renovación": así se actualiza el vencimiento.',ok:'Registrar pago',
    body:`<div class="fgrid">${dateField('m-pgf','Fecha del pago')}<div class="field"><label for="m-pgm">Monto (CLP)</label><input class="inp" type="number" inputmode="numeric" id="m-pgm"></div>
      <div class="field full"><label for="m-pgc">Concepto</label><input class="inp" id="m-pgc" placeholder="Ej.: Pago de mes adicional"></div>
      <div class="field"><label for="m-pgfo">N° de factura</label><input class="inp mono" id="m-pgfo" inputmode="numeric" placeholder="opcional"></div><div class="field"><label for="m-pgn">Nota</label><input class="inp" id="m-pgn" placeholder="opcional"></div></div>`,
    onOk:l=>{ const f=l.querySelector('#m-pgf').value, monto=Number(l.querySelector('#m-pgm').value)||0, concepto=l.querySelector('#m-pgc').value.trim();
      if(!f||!okDate(f)) return 'Falta la fecha o está mal escrita.'; if(!monto) return 'Falta el monto.';
      c.pagos.push({f,monto,concepto:concepto||'Otro pago',folio:l.querySelector('#m-pgfo').value.trim(),nota:l.querySelector('#m-pgn').value.trim()});
      note(c,f,'Pago registrado: '+(concepto||'Otro pago')+' por '+clp(monto)+'.'); save(c); render(true); toast('Pago registrado'); }});
}
function confirmModal(title,desc,ok,fn){ modal({title,desc,ok,danger:true,body:'',onOk:()=>{ fn(); }}); }

/* ---------- Exportar a Excel ---------- */
async function exportXlsx(what){
  toast('Preparando el archivo…');
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const add = (name, rows) => { const ws=XLSX.utils.json_to_sheet(rows.length?rows:[{'(sin datos)':''}]); const keys=Object.keys(rows[0]||{'(sin datos)':''}); ws['!cols']=keys.map(k=>({wch:Math.min(48,Math.max(k.length, ...rows.slice(0,200).map(r=>String(r[k]??'').length))+2)})); XLSX.utils.book_append_sheet(wb, ws, name); };
  const planCols = c => ({'Plan':c.plan||c.periodo||'','Monto del plan':Number(c.monto)||0});
  const cliRow = c => { const k=curK(c); return {'Razón social':nombre(c),'RUT empresa':c.rut,'Nombre de fantasía':c.fantasia,'Actividad económica':c.giro,'Patente':c.patente||'','Tipo de cliente':TIPO[c.tipo],'Origen':c.origen==='existente'?'Existente':'Nuevo','Etapa':stLabel(c.stage),'Desde':c.hist.length?last(c).f:'','Días en etapa':isFin(c)?'':daysIn(c),'Atrasado':isLate(c)?'Sí':'','Representante legal':c.rep,'RUT representante':c.repRut,'Dirección representante':c.repDir,'Comuna':c.repComuna,'Estado civil':c.repEC,'Oficio':c.repOficio,'Teléfono':c.tel,'WhatsApp':c.wa||'','Correo':c.email,'Persona de contacto':c.contacto,'Contador o intermediario':c.intermediario||'','Dirección anterior':c.dirAnt,'Fecha transferencia':c.transf&&c.transf.f||'','Inicio contrato':k?k.inicio:'','Aceptación del cambio':fAcepta(c),'Contrato inicial (cliente desde)':c.clienteDesde||'',...Object.fromEntries(anexosOf(c).map((f,i)=>['Anexo '+(i+1),f])),'Plan':c.plan||'','Duración':c.periodo||'','Monto':Number(c.monto)||0,'Estado contrato':k?KST[kStat(k)][0]:'','Vencimiento':k?kVenc(k):'','Factura N°':c.factura?c.factura.num:'','Fecha factura':c.factura?c.factura.f:'','Baja':c.baja?c.baja.t:'','Motivo baja':c.baja?c.baja.m:'','Fecha baja':c.baja?c.baja.f:'','Datos de contrato':faltan(c).length?'Faltan '+faltan(c).length:'Completos','Observaciones':c.obs,'Enlace contrato':c.enlace}; };
  let file='clientes';
  if(what==='clientes'||what==='todo'){ add('Clientes', S.clients.slice().sort((a,b)=>nombre(a).localeCompare(nombre(b))).map(cliRow)); }
  if(what==='todo'){
    const ks=[]; S.clients.forEach(c=>c.contratos.forEach((k,i)=>ks.push({'Cliente':nombre(c),'RUT':c.rut,'Plan':c.plan||'','Contrato':i+1,'Duración':k.periodo,'Inicio':k.inicio,'Vencimiento original':kVencOrig(k),'Renovaciones':k.renov.length,'Vencimiento vigente':kVenc(k),'Estado':KST[kStat(k)][0],'PA pendiente':k.pa&&k.pa.pend||'','PA enviada':k.pa&&k.pa.env||'','Factura N°':k.folio,'Monto':Number(k.monto)||0})));
    add('Contratos', ks);
    const rs=[]; S.clients.forEach(c=>c.contratos.forEach((k,i)=>k.renov.forEach((r,j)=>rs.push({'Cliente':nombre(c),'Contrato':i+1,'Renovación':j+1,'Fecha':r.f,'Nuevo vencimiento':r.venc,'Factura N°':r.folio||'','Monto':Number(r.monto)||0}))));
    add('Renovaciones', rs);
    const pgs=[]; S.clients.forEach(c=>pagosOf(c).forEach(x=>pgs.push({'Cliente':nombre(c),'RUT':c.rut,'Fecha':x.f,'Concepto':x.concepto,'Factura N°':x.folio,'Monto':x.monto===null?'':x.monto,'Nota':x.nota||''})));
    add('Pagos', pgs);
    const hs=[]; S.clients.forEach(c=>c.hist.forEach(h=>hs.push({'Cliente':nombre(c),'Tipo de cliente':TIPO[c.tipo],'Etapa':h.k==='baja'&&c.baja?c.baja.t:stLabel(h.k),'Fecha':h.f})));
    add('Etapas', hs);
    const ns=[]; S.clients.forEach(c=>c.notas.forEach(n=>ns.push({'Cliente':nombre(c),'Fecha':n.f,'Nota':n.t,'Por':n.by||''})));
    add('Bitácora', ns);
    exportExtras(add);
    file='ofiamerica-completo';
  }
  if(what==='facturas'||what==='todo'){ add('Facturas', S.clients.filter(c=>c.factura).sort((a,b)=>a.factura.f.localeCompare(b.factura.f)).map(c=>({'Cliente':nombre(c),'RUT':c.rut,'Tipo de cliente':TIPO[c.tipo],...planCols(c),'Factura N°':c.factura.num,'Fecha':c.factura.f,'Monto facturado':Number(c.factura.monto)||0}))); if(what==='facturas') file='facturas'; }
  if(what==='cambio'){ add('Cambio de dirección', S.clients.filter(enProceso).map(c=>({'Cliente':nombre(c),'RUT':c.rut,'Respuesta':RESP[respuesta(c)][0],'Etapa':stLabel(c.stage),'Desde':last(c).f,...planCols(c),'Estado contrato':curK(c)?KST[cStat(c)][0]:'','Teléfono':c.tel,'Correo':c.email}))); file='cambio-direccion'; }
  if(what==='peticiones'){ const t=[]; exportExtras((n,r)=>{ if(n==='Peticiones SII') t.push(r); }); add('Peticiones SII', t[0]); file='peticiones-sii'; }
  if(what==='correspondencia'){ const t=[]; exportExtras((n,r)=>{ if(n==='Correspondencia') t.push(r); }); add('Correspondencia', t[0]); file='correspondencia'; }
  if(what==='interesados'){ add('Interesados', S.prospects.map(prospRow)); file='interesados'; }
  if(what==='reporte'){
    const ym=(S.rmonth||curYM()).split('-').map(Number); const r=monthStats(ym[0],ym[1]);
    add('Resumen', [{'Mes':MESL[ym[1]]+' '+ym[0],'Cerrados':r.cerrados.length,'Por firmar':r.porFirmar.length,'Sin respuesta':r.sinResp.length,'En proceso':r.enProceso.length,'No aceptan el cambio':r.noAcepta.length,'No renuevan':r.noRenueva.length,'Ingreso del mes':r.ingreso,'Facturas nuevas':r.facturas.length,'Renovaciones facturadas':r.renov.length,'Otros pagos':r.otros.length}]);
    const det=[]; [['Cerrado',r.cerrados],['Por firmar',r.porFirmar],['Sin respuesta',r.sinResp],['En proceso',r.enProceso],['No acepta el cambio',r.noAcepta],['No renueva',r.noRenueva]].forEach(([g,arr])=>arr.forEach(c=>det.push({'Grupo':g,'Cliente':nombre(c),'RUT':c.rut,'Tipo de cliente':TIPO[c.tipo],'Etapa actual':stLabel(c.stage),...planCols(c),'Factura':c.factura?c.factura.num:'','Monto facturado':c.factura&&g==='Cerrado'?Number(c.factura.monto)||0:''})));
    add('Detalle', det); file='reporte-'+ym[0]+'-'+pad(ym[1]+1);
  }
  const out = XLSX.write(wb,{bookType:'xlsx',type:'array'});
  deliver(new Blob([out],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), file+'-'+TODAY_ISO+'.xlsx');
}
async function deliver(blob, name){
  const file = new File([blob], name, {type:blob.type});
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if(standalone && navigator.canShare && navigator.canShare({files:[file]})){
    try{ await navigator.share({files:[file], title:name}); return; }catch(e){ if(e && e.name==='AbortError') return; }
  }
  const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),5000);
  toast('Archivo listo: '+name);
}
function backup(){
  const data={app:'OfiAmérica · Gestión de clientes',version:__APP_VERSION__,exportado:new Date().toISOString(),ajustes:S.set,clientes:S.clients,interesados:S.prospects};
  deliver(new Blob([JSON.stringify(data,null,1)],{type:'application/json'}),'respaldo-ofiamerica-'+TODAY_ISO+'.json');
}

/* ---------- Eventos ---------- */
document.addEventListener('click',e=>{
  const go=e.target.closest('[data-go]'); if(go && !e.target.closest('a,button')){ location.hash=go.dataset.go; return; }
  const th=e.target.closest('[data-th]'); if(th){ setTheme(th.dataset.th); render(true); return; }
  if(e.target.closest('.layer')) return;
  const b=e.target.closest('[data-act],[data-board],[data-bfilter],[data-btipo],[data-ctipo],[data-rfilter],[data-ntipo],[data-rgrp],[data-kfilter],[data-csin],[data-ccerr]'); if(!b) return;
  if(b.dataset.board){ S.boardSet=b.dataset.board; S.boardTipo=''; render(true); return; }
  if(b.dataset.bfilter){ S.boardFilter=b.dataset.bfilter; render(true); return; }
  if(b.dataset.btipo!==undefined){ S.boardTipo=b.dataset.btipo; render(true); return; }
  if(b.dataset.ctipo!==undefined){ S.ctipo=b.dataset.ctipo; render(true); return; }
  if(b.dataset.rfilter!==undefined){ S.rfilter=b.dataset.rfilter; render(true); return; }
  if(b.dataset.rgrp!==undefined){ S.rgrp=b.dataset.rgrp; render(true); return; }
  if(b.dataset.kfilter!==undefined){ S.kfilter=b.dataset.kfilter; S.kmore=false; render(true); return; }
  if(b.dataset.csin){ S.csin=!S.csin; render(true); return; }
  if(b.dataset.ccerr){ S.ccerr=!S.ccerr; render(true); return; }
  if(b.dataset.ntipo){ if(b.disabled) return; const fid=(document.getElementById('cform')||{dataset:{}}).dataset.id; keepForm(()=>{ if(fid) S.editTipo={id:fid,t:b.dataset.ntipo}; else S.newTipo=b.dataset.ntipo; }); return; }
  const act=b.dataset.act; const c=b.dataset.id?byId(b.dataset.id):null;
  if(b.dataset.id && !c && act!=='delclient') { toast('Este cliente ya no existe.'); return; }
  if(act==='cleardate'){ const x=document.getElementById(b.dataset.for); if(x){ x.value=''; x.dispatchEvent(new Event('change',{bubbles:true})); } return; }
  if(act==='back'){ e.preventDefault(); if(history.length>1) history.back(); else location.hash='#inicio'; }
  else if(act==='quick'){ quickModal(c); }
  else if(act==='tipoff'){ S.tipOff=true; lsSet('ofi-tipoff','1'); render(true); }
  else if(act==='addk'){ addKModal(c); }
  else if(act==='advance'){ const a=ACTIONS[c.stage](c)[Number(b.dataset.i)]; if(a) doAction(c,a); }
  else if(act==='factura'){ facturaModal(c); }
  else if(act==='baja'){ bajaModal(c,b.dataset.bt); }
  else if(act==='acepta'){ if(c.stage==='por_contactar') c.hist.push({k:'contactado',f:TODAY_ISO}); advance(c,{to:'acepta'},TODAY_ISO); }
  else if(act==='contactar'){ advance(c,{to:'contactado'},TODAY_ISO); }
  else if(act==='undo'){ if(c.hist.length>1){ const h=c.hist.pop(); c.stage=last(c).k; if(h.k==='facturado'){ c.factura=null; const k=curK(c); if(k&&k.manual){ k.folio=''; } else c.contratos.pop(); } if(h.k==='baja'){ c.tipo=c.tipoAntes||'C'; c.baja=null; const k=curK(c); if(c.susp&&k&&k.pa){ delete k.pa.env; c.susp=false; } } if(h.k==='clave') c.clave=false; save(c); render(true); toast('Se deshizo: '+(h.k==='baja'?'baja':stLabel(h.k).toLowerCase())); } }
  else if(act==='obsedit'){ S.obsEdit=c.id; render(true); const t=document.getElementById('obs-edit'); if(t){ t.focus(); t.setSelectionRange(t.value.length,t.value.length); } }
  else if(act==='obscancel'){ S.obsEdit=null; render(true); }
  else if(act==='obssave'){ const v=document.getElementById('obs-edit').value.trim(); c.obs=v; c.obsF=TODAY_ISO; S.obsEdit=null; save(c); render(true); toast(v?'Observaciones guardadas':'Observaciones borradas'); }
  else if(act==='note'){ const t=document.getElementById('note-new'); const v=t.value.trim(); if(!v){ t.focus(); return; } note(c,TODAY_ISO,v); save(c); render(true); toast('Nota agregada'); }
  else if(act==='delnote'){ const i=Number(b.dataset.i); confirmModal('Borrar nota','"'+esc(String(c.notas[i].t).slice(0,120))+'"','Borrar',()=>{ c.notas.splice(i,1); save(c); render(true); toast('Nota borrada'); }); }
  else if(act==='editdate'){ S.editDate=b.dataset.key; render(true); const hi=b.dataset.key.split(':')[1]; const inp=document.getElementById('ed-'+hi); if(inp) inp.focus(); }
  else if(act==='estado'){ exportEstado().catch(err=>{ console.error(err); toast('No se pudo crear el reporte.'); }); }
  else if(act==='export'){ exportXlsx(b.dataset.what).catch(err=>{ console.error(err); toast('No se pudo crear el archivo.'); }); }
  else if(act==='backup'){ backup(); }
  else if(act==='kmore'){ S.kmore=true; render(true); }
  else if(act==='rmore'){ S.rmore=true; render(true); }
  else if(act==='pago'){ pagoModal(c); }
  else if(act==='delpago'){ const i=Number(b.dataset.i); const pg=c.pagos[i]; if(!pg) return; confirmModal('Eliminar pago','Se borrará el pago de '+clp(pg.monto)+' del '+fdate(pg.f)+'.','Eliminar',()=>{ c.pagos.splice(i,1); save(c); render(true); toast('Pago eliminado'); }); }
  else if(act==='renovar'){ const k=c.contratos[Number(b.dataset.k)]; if(k) renovarModal(c,k); }
  else if(act==='delk'){ const ki=Number(b.dataset.k); confirmModal('Quitar contrato '+(ki+1),'Se borra este contrato con sus renovaciones. Úsalo solo para corregir un error.','Quitar',()=>{ c.contratos.splice(ki,1); note(c,TODAY_ISO,'Se quitó el contrato '+(ki+1)+'.'); save(c); render(true); toast('Contrato quitado'); }); }
  else if(act==='papend'){ paModal(c,'pend'); }
  else if(act==='paenv'){ paModal(c,'env'); }
  else if(act==='delclient'){ const id=b.dataset.id; const cc=byId(id); if(!cc) return; confirmModal('Eliminar cliente',`Se borrará <b>${esc(nombre(cc))}</b> con sus etapas, contratos y bitácora. Esto no se puede deshacer desde la app.`,'Eliminar',()=>{ S.clients=S.clients.filter(x=>x.id!==id); api.deleteClient(id); location.hash='#clientes'; toast('Cliente eliminado'); }); }
  else if(act==='logout'){ api.signOut().finally(()=>{ S.user=null; S.loaded=false; S.clients=[]; authMode='login'; location.hash='#inicio'; render(); }); }
  else if(act==='toreset'){ authMode='reset'; render(); }
  else if(act==='tologin'){ authMode='login'; render(); }
  else if(act==='retry'){ S.loadErr=null; render(); loadData(); }
  else if(act==='flush'){ flush().then(n=>{ toast(n?'Cambios enviados':'Aún sin conexión'); render(true); }); }
  else if(act==='savename'){ const v=document.getElementById('set-name').value.trim(); api.updateName(v).then(()=>{ S.user.name=v; render(true); toast('Nombre guardado'); }).catch(()=>toast('No se pudo guardar el nombre.')); }
  else if(act==='chpass'){ modal({title:'Cambiar contraseña',ok:'Guardar',body:`<div class="field"><label for="m-p1">Nueva contraseña</label><input class="inp" type="password" id="m-p1" autocomplete="new-password"><span class="hint">Mínimo 8 caracteres.</span></div><div class="field"><label for="m-p2">Repite la contraseña</label><input class="inp" type="password" id="m-p2" autocomplete="new-password"></div>`,
      onOk:l=>{ const p1=l.querySelector('#m-p1').value, p2=l.querySelector('#m-p2').value; if(p1.length<8) return 'Usa al menos 8 caracteres.'; if(p1!==p2) return 'Las contraseñas no coinciden.'; api.updatePassword(p1).then(()=>toast('Contraseña cambiada')).catch(e=>toast('No se pudo cambiar: '+e.message)); }}); }
  else if(act==='checkupd'){ if(updateSW){ toast('Buscando actualización…'); navigator.serviceWorker && navigator.serviceWorker.getRegistration().then(r=>r&&r.update()).then(()=>setTimeout(()=>toast('Tienes la versión más reciente'),2500)); } else toast('Tienes la versión más reciente'); }
});
// Mantiene lo escrito en el formulario al cambiar el tipo de caso.
function keepForm(fn){ const vals={}; document.querySelectorAll('#cform [id^="f-"]').forEach(x=>vals[x.id]=x.value); fn(); render(true); Object.entries(vals).forEach(([id,v])=>{ const x=document.getElementById(id); if(x && !(id==='f-tf' && v===TODAY_ISO && !x.value)) x.value=v; }); }

document.addEventListener('change',e=>{
  const t=e.target; if(t.closest('.layer')) return;
  if(t.dataset.editDate){ if(t.value && !okDate(t.value)){ toast(DATE_MSG); return; } const [ci,hi0]=t.dataset.editDate.split(':'); const hi=Number(hi0); const c=byId(ci); if(!c) return; const prev=c.hist[hi-1], nxt=c.hist[hi+1];
    if(!t.value) return; if(prev&&t.value<prev.f){ toast('No puede ser anterior a '+fdate(prev.f)); return; } if(nxt&&t.value>nxt.f){ toast('No puede ser posterior a '+fdate(nxt.f)); return; }
    c.hist[hi].f=t.value; if(c.hist[hi].k==='facturado'&&c.factura){ c.factura.f=t.value; const k=curK(c); if(k&&!k.manual) k.inicio=t.value; } if(c.hist[hi].k==='baja'&&c.baja) c.baja.f=t.value; S.editDate=null; save(c); render(true); toast('Fecha corregida'); }
  if(t.id==='adv-date') S.advDate=t.value;
  if(t.dataset.setstage && t.value){ const c=byId(t.dataset.setstage); const k=t.value; t.value='';
    modal({title:'Cambiar etapa',desc:esc(nombre(c))+': de "'+esc(stLabel(c.stage))+'" a "'+esc(stLabel(k))+'". Úsalo para corregir o para ponerte al día con un caso.',ok:'Cambiar etapa',
      body:dateField('m-sf','Fecha'),
      onOk:l=>{ const f=l.querySelector('#m-sf').value||TODAY_ISO; if(f<last(c).f) return 'La fecha no puede ser anterior al último paso ('+fdate(last(c).f)+').'; c.hist.push({k,f}); c.stage=k; note(c,f,'Etapa cambiada a mano: '+stLabel(k)+'.'); save(c); render(true); toast('Etapa cambiada'); }}); }
  if(t.id==='rmonth'){ S.rmonth=t.value; render(true); }
  if(t.id==='cint'){ S.cint=t.value; render(true); }
  if(t.id==='set-plazo'){ S.set.plazo=Math.min(60,Math.max(1,Number(t.value)||3)); saveSettings(); render(true); toast('Ahora un caso se atrasa después de '+S.set.plazo+' días'); }
  if(t.id==='set-anticipo'){ S.set.anticipo=Math.min(365,Math.max(1,Number(t.value)||30)); saveSettings(); render(true); toast('Aviso de vencimiento: '+S.set.anticipo+' días antes'); }
  if(t.dataset.monto){ S.set.montos=Object.assign({},S.set.montos,{[t.dataset.monto]:Math.max(0,Number(t.value)||0)}); saveSettings(); toast('Valor del plan '+t.dataset.monto.toLowerCase()+' guardado'); }
  if(t.id==='set-dir'){ const v=t.value.trim(); if(v){ S.set.nuevaDir=v; saveSettings(); render(true); toast('Nueva dirección guardada'); } }
  if(t.id==='f-periodo'){ const m=document.getElementById('f-monto'); if(m && montoDe(t.value)) m.value=montoDe(t.value); }
  if(t.id==='f-rut'||t.id==='f-reprut'){ const r=normRut(t.value); if(r) t.value=r; }
});
let searchTimer;
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.id==='q-clientes'||t.id==='q-cambio'){ clearTimeout(searchTimer); searchTimer=setTimeout(()=>{ const pos=t.selectionStart; if(t.id==='q-clientes') S.q=t.value; else S.rq=t.value; render(true); const n=document.getElementById(t.id); if(n){ n.focus(); try{ n.setSelectionRange(pos,pos); }catch(_){} } },180); }
});
document.addEventListener('keydown',e=>{
  if(e.target.id==='gsearch' && e.key==='Enter'){ S.q=e.target.value; S.ctipo=''; location.hash='#clientes'; }
  if(e.key==='Escape'){ const l=document.querySelector('.layer:last-of-type'); if(l) l.remove(); }
});
document.addEventListener('submit',e=>{
  e.preventDefault();
  const fid=e.target.id;
  if(fid==='loginf'||fid==='resetf'||fid==='newpassf'){ authSubmit(e.target); return; }
  if(fid!=='cform') return;
  const g=id=>{ const x=document.getElementById('f-'+id); return x?x.value.trim():''; };
  const id=e.target.dataset.id; const existing=id?byId(id):null; const tipo=existing?existing.tipo:(S.newTipo||'A');
  const errBox=document.getElementById('ferr');
  const fail=msg=>{ errBox.innerHTML=`<div class="lock" style="background:var(--bad-soft);color:var(--bad)">${ico('alert')}<span>${msg}</span></div>`; errBox.scrollIntoView({block:'center',behavior:'smooth'}); };
  const bd=badDates(e.target); if(bd) return fail(bd);
  const need=[['razon','Razón social'],['rep','Nombre del representante legal'],['reprut','RUT del representante legal']];
  const miss=need.filter(([k])=>!g(k)).map(([,l])=>l);
  if(miss.length) return fail('Faltan campos obligatorios: '+miss.join(', ')+'.');
  let r=g('rut'); if(r){ const nr=normRut(r); if(!nr) return fail('El RUT de la empresa no es válido. Revisa los números y el dígito verificador (por ejemplo 76.123.456-7).'); r=nr; }
  const rr=normRut(g('reprut')); if(!rr) return fail('El RUT del representante legal no es válido. Revisa los números y el dígito verificador (por ejemplo 12.345.678-9).');
  if(r){ const dup=S.clients.find(x=>x.id!==id&&rutKey(x.rut)===rutKey(r)); if(dup) return fail(`Ya existe un cliente con el RUT ${esc(r)}: <a class="link" href="#cliente-${dup.id}">${esc(nombre(dup))}</a>.`); }
  const em=g('email'); if(em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return fail('El correo no parece válido.');
  let enl=g('enlace'); if(enl && !safeUrl(enl) && /^[\w-]+(\.[\w-]+)+([\/?#:].*)?$/.test(enl)) enl='https://'+enl;
  const per=g('periodo')||'Anual';
  const data={razon:g('razon'),fantasia:g('fantasia'),giro:g('giro'),patente:['Sí','No'].includes(g('patente'))?g('patente'):'',rut:r,rep:g('rep'),repRut:rr,repDir:g('repdir'),repComuna:g('repcom'),repEC:g('repec'),repOficio:g('repof'),contacto:g('contacto'),email:em,tel:g('tel'),plan:'Oficina virtual '+per.toLowerCase(),monto:Number(g('monto'))||montoDe(per),periodo:per,obs:g('obs'),enlace:enl};
  if(document.getElementById('f-dir')) data.dirAnt=g('dir');
  data.wa=g('wa'); data.intermediario=g('interm');
  if(g('facepta') && g('facepta')>TODAY_ISO) return fail('La fecha de aceptación del cambio no puede ser futura.');
  if(document.getElementById('f-desde')){ const d=g('desde'); if(d && d>TODAY_ISO) return fail('La fecha "Cliente desde" no puede ser futura.'); data.clienteDesde=d; }
  if(existing && S.editTipo && S.editTipo.id===id && S.editTipo.t!==existing.tipo && existing.tipo!=='D'){
    const nt=S.editTipo.t, ord=startStages(nt); const et=ord.includes(g('etapa'))?g('etapa'):ord[0]; const ef=g('etapaf')||TODAY_ISO;
    if(ef>TODAY_ISO) return fail('La fecha de la etapa no puede ser futura.');
    const antes='"'+TIPO[existing.tipo]+'", etapa "'+stLabel(existing.stage)+'"';
    existing.hist=[{k:ord[0],f:ef}]; for(let i=1;i<=ord.indexOf(et);i++) existing.hist.push({k:ord[i],f:ef});
    existing.stage=et; existing.tipo=nt; existing.origen=nt==='C'?'existente':'nuevo'; existing.clave=ord.includes('clave')&&ord.indexOf(et)>=ord.indexOf('clave');
    if(nt==='C'){ existing.transf=null; existing.factura=existing.factura||null; }
    note(existing,TODAY_ISO,'Tipo de cliente cambiado: antes '+antes+'; ahora "'+TIPO[nt]+'", etapa "'+stLabel(et)+'".');
    S.editTipo=null;
  }
  if(existing){ if(existing.obs!==data.obs) data.obsF=TODAY_ISO; Object.assign(existing,data); applyDates(existing,g); save(existing); location.hash='#cliente-'+id; toast('Datos guardados'); return; }
  if(data.obs) data.obsF=TODAY_ISO;
  const f=g('tf')||TODAY_ISO;
  const isC=tipo==='C'; const kini=g('kini');
  const ord=startStages(tipo); const et=ord.includes(g('etapa'))?g('etapa'):ord[0]; const ef=g('etapaf')||TODAY_ISO;
  if(ef>TODAY_ISO) return fail('La fecha de la etapa no puede ser futura.');
  if(!isC && et!==ord[0] && ef<f) return fail('La fecha de la etapa no puede ser anterior a la transferencia.');
  const hist=[{k:ord[0],f:isC?ef:f}]; for(let i=1;i<=ord.indexOf(et);i++) hist.push({k:ord[i],f:ef});
  const c=normClient(Object.assign({id:uid(),tipo,origen:isC?'existente':'nuevo',createdAt:new Date().toISOString(),createdBy:S.user?S.user.email:'',notas:[],factura:null,baja:null,clave:false,contratos:[],transf:isC?null:{f,ref:g('tr')},hist,stage:et,clave:ord.indexOf(et)>=ord.indexOf('clave')&&ord.includes('clave')},data));
  if(et!==ord[0]) note(c,TODAY_ISO,'Registrado en la etapa "'+stLabel(et)+'" (caso que ya venía avanzado).');
  applyDates(c,g); if(!isC) c.transf={f,ref:g('tr')};
  if(S.prefill && S.prefill.pid){ const p=prospById(S.prefill.pid); if(p){ p.hist.push({k:'convertido',f:TODAY_ISO}); p.stage='convertido'; p.clientId=c.id; save(p); } note(c,TODAY_ISO,'Venía de Interesados (consulta por '+(S.prefill.canal||'contacto')+').'); }
  S.prefill=null;
  S.clients.push(c); save(c); S.newTipo=null; location.hash='#cliente-'+c.id; toast('Cliente registrado en la etapa "'+stLabel(c.stage)+'"');
});

/* ---------- Acceso ---------- */
async function authSubmit(form){
  const err=form.querySelector('#lg-err'); const btn=form.querySelector('button[type=submit]'); err.textContent=''; btn.disabled=true;
  try{
    if(form.id==='newpassf'){
      const p1=form.querySelector('#np-1').value, p2=form.querySelector('#np-2').value;
      if(p1.length<8) throw new Error('Usa al menos 8 caracteres.'); if(p1!==p2) throw new Error('Las contraseñas no coinciden.');
      await api.updatePassword(p1); authMode='login'; toast('Contraseña guardada'); render(); loadData(); return;
    }
    const email=form.querySelector('#lg-u').value.trim(); if(!email) throw new Error('Escribe tu correo.'); lsSet('ofi-last-email',email);
    if(form.id==='resetf'){ await api.resetPassword(email); authMode='login'; render(); toast('Si el correo está registrado, te llegará un enlace en unos minutos.'); return; }
    const pw=form.querySelector('#lg-p').value; if(!pw) throw new Error('Escribe tu contraseña.');
    S.user=await api.signIn(email,pw); S.loaded=false; location.hash='#inicio'; render(); loadData();
  }catch(e){ err.textContent=e.message||String(e); btn.disabled=false; }
}

async function loadData(){
  try{
    await flush();
    const {clients,settings}=await api.loadAll();
    splitRows(clients);
    S.clients.filter(c=>c._mig).forEach(c=>{ delete c._mig; save(c); });
    S.set=Object.assign(JSON.parse(JSON.stringify(DEF_SETTINGS)),settings||{});
    S.loaded=true; S.loadErr=null; render();
    if(!subscribed){ subscribed=true; api.subscribe(onRemoteClient,onRemoteSettings); }
  }catch(e){
    console.error(e);
    const det=[e.code,e.message].filter(Boolean).join(' · ');
    S.loadErr = (/permission|policy|401|403|JWT/i.test(String(e.message||'')+' '+String(e.code||'')) ? 'Tu usuario no tiene acceso a los datos. Revisa que tu correo esté autorizado.' : 'No se pudieron cargar los datos. Revisa tu conexión a internet.') + (det?' (Detalle: '+det+')':'');
    render();
  }
}
let subscribed=false;
const busy = () => !!document.querySelector('.layer') || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.id!=='gsearch') || !!document.getElementById('cform');
function rerenderRemote(){ if(!S.loaded) return; if(busy()) S.stale=true; else render(true); }
function onRemoteClient(type,payload){
  if(type==='delete'){ S.clients=S.clients.filter(c=>c.id!==payload); S.prospects=S.prospects.filter(p=>p.id!==payload); }
  else if(payload && payload.kind==='prospecto'){ const p=normProsp(payload); const i=S.prospects.findIndex(x=>x.id===p.id); if(i>=0){ if((S.prospects[i].updatedAt||'')>(p.updatedAt||'')) return; S.prospects[i]=p; } else S.prospects.push(p); }
  else { const c=normClient(payload); const i=S.clients.findIndex(x=>x.id===c.id); if(i>=0){ if((S.clients[i].updatedAt||'')>(c.updatedAt||'')) return; S.clients[i]=c; } else S.clients.push(c); }
  rerenderRemote();
}
function onRemoteSettings(s){ S.set=Object.assign(JSON.parse(JSON.stringify(DEF_SETTINGS)),s); rerenderRemote(); }
function updateSync(){ const p=document.querySelector('.top [data-act="flush"]'); if(!p && pendingCount()) rerenderRemote(); }

// Al volver a la app (por ejemplo, al abrirla en el iPhone), se recargan los datos.
let lastLoad=Date.now();
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible' && S.user && S.loaded && Date.now()-lastLoad>30000){ lastLoad=Date.now(); refreshQuiet(); } });
window.addEventListener('online',()=>{ flush().then(n=>{ if(n){ toast('Conexión recuperada: cambios enviados'); } rerenderRemote(); }); });
async function refreshQuiet(){ try{ await flush(); const {clients,settings}=await api.loadAll(); splitRows(clients); if(settings) S.set=Object.assign(JSON.parse(JSON.stringify(DEF_SETTINGS)),settings); rerenderRemote(); }catch(_){} }

/* ---------- Tema ---------- */
function setTheme(t){ const r=document.documentElement; if(t==='system') r.removeAttribute('data-theme'); else r.setAttribute('data-theme',t); lsSet('ofi-theme',t); S.theme=t; syncThemeColor(); }
function syncThemeColor(){ const dark = S.theme==='dark' || (S.theme==='system' && matchMedia('(prefers-color-scheme: dark)').matches); document.querySelectorAll('meta[name="theme-color"]').forEach(m=>m.setAttribute('content', dark?'#0d1b1c':'#f4fbfb')); }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',syncThemeColor);
setTheme(S.theme);

/* ---------- Actualizaciones automáticas ---------- */
let updateSW=null;
if('serviceWorker' in navigator && import.meta.env.PROD){
  updateSW = registerSW({
    immediate:true,
    onNeedRefresh(){ if(busy()){ toast('Hay una versión nueva: se aplicará al terminar lo que estás haciendo.'); const t=setInterval(()=>{ if(!busy()){ clearInterval(t); updateSW(true); } },4000); } else updateSW(true); },
    onRegisteredSW(_u,reg){ if(reg) setInterval(()=>reg.update(),30*60*1000); document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible') reg && reg.update(); }); }
  });
}

/* ---------- Inicio ---------- */
(async function boot(){
  render();
  if(/type=recovery/.test(location.hash)) authMode='newpass';
  try{
    await api.onAuth((ev,user)=>{ if(ev==='PASSWORD_RECOVERY'){ authMode='newpass'; S.user=user; render(); } else if(ev==='SIGNED_OUT'){ S.user=null; S.loaded=false; render(); } else if(user && S.user){ S.user=Object.assign(S.user,user); } });
    S.user=await api.getUser();
  }catch(e){ console.error(e); }
  if(/access_token|error_description/.test(location.hash)){ if(/error_description/.test(location.hash)) toast('El enlace expiró o no es válido. Pide uno nuevo.'); history.replaceState(null,'',location.pathname+'#inicio'); }
  render();
  if(S.user && authMode!=='newpass') loadData();
})();
