import { useState, useEffect } from "react";
import { DateTime } from "luxon";
import { fases, filtros, limite, requiereHora, zona, validarCambio,
  type Fase, type Filtro, type Fuente, type Solicitud, type Contacto } from "@/lib/solicitudes-demo";
import "./bandeja.css";
import RespuestaHuecos from "./RespuestaHuecos";

const etiquetas = {comparativa:"Comparativa dental",abiertas:"Abiertas",reservada:"Demos reservadas",cerrada:"Cerradas",excluida:"No contactar"};
const acciones = {pendiente:"Revisar petición",seguimiento:"Retomar conversación",reservada:"Comprobar asistencia",
  realizada:"Revisar próximo paso",cerrada:"Cerrada",excluida:"Contacto bloqueado"};
function fecha(iso:string, formato="dd LLL yyyy · HH:mm") {
  return DateTime.fromISO(iso,{zone:zona}).setLocale("es").toFormat(formato);
}
function mensaje(e:unknown) {return e instanceof Error ? e.message : "No se ha podido completar la operación."}

function Ficha({fila,fuente,actualizar}: {fila:Solicitud; fuente:Fuente; actualizar:()=>void}) {
  const [fase,setFase] = useState<Fase>(fila.fase);
  const [hora,setHora] = useState(fila.proxima_at ? fecha(fila.proxima_at,"yyyy-MM-dd'T'HH:mm") : "");
  const [error,setError] = useState("");
  const [contacto,setContacto] = useState<Contacto|null>(null);
  const [ocupado,setOcupado] = useState(false);
  async function ver(){
    setError(""); setOcupado(true);
    try { setContacto(await fuente.contacto(fila.id)); }
    catch (e) {setError(mensaje(e))}
    finally {setOcupado(false)}
  }
  async function guardar(){
    const cambio = {id:fila.id,revision:fila.revision,fase,hora};
    if (!validarCambio(cambio)) {setError("Elige una fecha futura válida en hora de Madrid.");return}
    if (fase==="excluida" && !window.confirm("¿Bloquear esta solicitud? No podrás reabrirla desde la bandeja.")) return;
    setOcupado(true); setError("");
    try {await fuente.guardar(cambio);actualizar()}
    catch(e){setError(mensaje(e))}
    finally{setOcupado(false)}
  }
  return <div className="cn-ficha">
    <div><small>Petición #{fila.id} · {fecha(fila.creado_at)}</small>
      <h2>{fila.nombre}</h2><p>{fila.origen || "Origen sin registrar"}</p>
      {fila.fase!=="excluida" && fila.fase!=="cerrada" && <div>
        {contacto && <p><b>{contacto.email}</b><br/>{contacto.telefono}</p>}
        <button disabled={ocupado} onClick={()=>contacto?setContacto(null):ver()}>
          {contacto?"Ocultar contacto":"Mostrar contacto"}</button>
        {(fila.origen?.endsWith("/huecos") || fila.origen?.startsWith("comparativa/")) && fase === fila.fase &&
          <RespuestaHuecos fase={fila.fase} comparativa={fila.origen?.startsWith("comparativa/")}/>}
      </div>}
    </div>
    {fila.fase==="excluida"? <p>Se ha bloqueado el contacto para esta petición. Comprueba otras solicitudes de la misma empresa.</p> :
    <form onSubmit={e=>{e.preventDefault();void guardar()}}>
      <label>Estado<select disabled={ocupado} value={fase} onChange={e=>{
        setFase(e.target.value as Fase);setHora("");setError("");setContacto(null);
      }}>{Object.entries(fases).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
      {requiereHora(fase) && <label>{fase==="reservada"?"Hora acordada para la demo":"Próxima revisión"} · Madrid
        <input type="datetime-local" value={hora} disabled={ocupado} required onChange={e=>setHora(e.target.value)}/></label>}
      <p>{fase==="reservada"?"Registra solo una hora ya acordada. Esto no crea un evento en el calendario.":
        fase==="realizada"?"Confirma la asistencia y fija cuándo revisar el siguiente paso.":
        fase==="excluida"?"Bloqueo definitivo de esta ficha. Revisa posibles duplicados.":"Los cambios son internos. No se enviará ningún mensaje."}</p>
      <button className="cn-primario" disabled={ocupado}>Guardar cambio</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

export default function Bandeja({fuente}: {fuente:Fuente}) {
  const [vista,setVista] = useState<{filtro:Filtro;pagina:number}>({filtro:"abiertas",pagina:0});
  const [lista,setLista] = useState<{filas:Solicitud[]; total:number}|null>(null);
  const [abierta,setAbierta] = useState<number|null>(null);
  const [error,setError] = useState("");
  const [aviso,setAviso] = useState("");
  const [ahora,setAhora] = useState(()=>Date.now());
  useEffect(()=>{
    const timer = window.setInterval(()=>setAhora(Date.now()),30000);
    return ()=>window.clearInterval(timer);
  },[]);
  const {filtro,pagina} = vista;
  function cargar(f:Filtro,p=0,nota=""){
    setError("");setLista(null);setAbierta(null);setAviso(nota);setVista({filtro:f,pagina:p});
  }
  useEffect(()=>{
    let activa = true;
    fuente.listar(vista.filtro,vista.pagina).then(data=>{
      if (activa) setLista(data);
    }).catch(e=>{if(activa)setError(mensaje(e))});
    return ()=>{activa=false};
  },[vista,fuente]);
  return <div className="cn-demo">
    <div className="cn-linea"><div><small>Dirección · ClinicNova</small>
      <h1>Solicitudes de demo</h1></div>
      <button onClick={()=>cargar(filtro,pagina)}>Actualizar</button>
    </div>
    <p>Bandeja comercial de todas las solicitudes web. Horas de Madrid.</p>
    <nav aria-label="Filtrar solicitudes">{filtros.map(f=><button key={f} aria-pressed={filtro===f}
       onClick={()=>cargar(f)}>{etiquetas[f]} {filtro===f && lista && <b>{lista.total}</b>}</button>)}</nav>
    {filtro === "comparativa" && <p>Solicitudes recibidas desde la guía dental en todas las fases. El total incluye las cerradas y las marcadas para no contactar.</p>}
    {aviso && <p role="status">{aviso}</p>}
    {error && <p role="alert">{error}</p>}
    {!error && !lista && <p role="status">Cargando solicitudes…</p>}
    {lista && <div className="cn-lista">
      <div className="cn-fila cn-cab"><span>Clínica y entrada</span><span>Estado</span><span>Próxima acción</span><span/></div>
      {lista.filas.length===0 && <p>No hay solicitudes en esta página.</p>}
      {lista.filas.map(fila=>{
        const expandida=abierta===fila.id;
        const vencida=fila.proxima_at && Date.parse(fila.proxima_at)<=ahora;
        return <div key={fila.id} className="cn-grupo">
          <button className="cn-fila" aria-expanded={expandida} onClick={()=>setAbierta(expandida?null:fila.id)}>
            <span><strong>{fila.nombre}</strong><small>#{fila.id} · {fecha(fila.creado_at)}{fila.origen?.startsWith("comparativa/") ? " · Comparativa dental" : fila.origen?.endsWith("/huecos") && " · Recuperación de huecos"}</small></span>
            <span><span className={"cn-tag cn-"+fila.fase}>{fases[fila.fase]}</span></span>
            <span>{acciones[fila.fase]}{fila.proxima_at&&<small className={vencida?"cn-aviso":""}>
              {vencida?"Por revisar · ":""}{fecha(fila.proxima_at)}</small>}</span>
            <span aria-hidden="true">{expandida?"−":"+"}</span>
          </button>
          {expandida&&<Ficha fila={fila} fuente={fuente} actualizar={()=>cargar(filtro,0,"Cambio guardado.")}/>}
        </div>;
      })}
      {(pagina>0 || lista.total>limite)&&<div className="cn-linea">
        <button disabled={!pagina} onClick={()=>cargar(filtro,pagina-1)}>Anterior</button>
        <span>Página {pagina+1}</span><button disabled={(pagina+1)*limite>=lista.total}
        onClick={()=>cargar(filtro,pagina+1)}>Siguiente</button>
      </div>}
    </div>}
  </div>;
}
