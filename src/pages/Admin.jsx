import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useShop } from "../Store.jsx";
import {
  productService,
  authService,
  orderService,
  communityService,
  tournamentService,
} from "../api/services";
import { PageTitle, ErrorMessage } from "../components";
import { money, price } from "../database";

const TABS = [
  ["products", "Productos"],
  ["users", "Usuarios"],
  ["orders", "Órdenes"],
  ["messages", "Mensajes"],
  ["reservations", "Reservas"],
  ["tournaments", "Torneos"],
];

const INITIAL_FORM = {
  title: "",
  game: "",
  mode: "LIGUILLA",
  maxParticipants: 8,
  jornadas: 1,
  date: "",
  image: "valorant.png",
  prize: "",
};

const INITIAL_DATA = {
  products: [],
  users: [],
  orders: [],
  messages: [],
  reservations: [],
  tournaments: [],
};

export function Admin() {
  const { user, setNotice } = useShop();
  const [tab, setTab] = useState("products");
  const [data, setData] = useState(INITIAL_DATA);
  const [error, setError] = useState("");
  const [form, setForm] = useState(INITIAL_FORM);
  const [productForm, setProductForm] = useState({ nombre: "", categoriaId: 1, precio: "", descripcion: "", stock: 0, descuento: 0, tipo: "juego", imagen: "" });
  const [categories, setCategories] = useState([]);
  const [editingProduct, setEditingProduct] = useState(null);
  const [editingTournament, setEditingTournament] = useState(null);

  const isAdmin = user?.rol === "ADMIN" || user?.role === "admin";

  const load = useCallback(async () => {
    try {
      setData(
        Object.fromEntries(
          ["products", "users", "orders", "messages", "reservations", "tournaments"].map(
            (key) => [key, []]
          )
        )
      );

      const results = await Promise.allSettled([
        productService.getAll(),
        authService.getAll(),
        orderService.getAll(),
        communityService.getMensajes(),
        communityService.getReservas(),
        tournamentService.getAll(),
      ]);
      productService.getCategorias().then(setCategories).catch(() => {});
      const value = (index) => results[index].status === "fulfilled" ? results[index].value : [];
      setData({
        products: value(0),
        users: value(1),
        orders: value(2),
        messages: value(3),
        reservations: value(4),
        tournaments: value(5),
      });
      const failed = results.filter((result) => result.status === "rejected");
      if (failed.length === results.length) {
        setError(failed[0].reason?.response?.data?.error || failed[0].reason?.message || "No se pudo cargar ningún servicio.");
      } else {
        // Una sección puede fallar sin ocultar los datos que sí respondieron.
        setError("");
        if (failed.length) console.warn("Algunos servicios no respondieron:", failed);
      }
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  if (!user || !isAdmin) {
    return (
      <main className="container section">
        <PageTitle title="Administración" />
        <p>Necesitas una cuenta administradora para entrar.</p>
        <Link className="btn btn-lime" to="/login?next=/admin">
          Ingresar como administrador
        </Link>
      </main>
    );
  }

  const updateStatus = async (action) => {
    try {
      await action;
      await load();
      setNotice("Estado actualizado.");
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
  };

  const handleSaveTournament = async () => {
    const maxParticipants = Number(form.maxParticipants);
    if (!form.title.trim() || !form.game.trim() || !form.date || !form.image) {
      return setError("Completa todos los campos del torneo.");
    }
    if (!Number.isInteger(maxParticipants) || maxParticipants < 2 || maxParticipants > 32) {
      return setError("El máximo de jugadores debe ser un número entero entre 2 y 32.");
    }
    const jornadas = Number(form.jornadas);
    if (form.mode === "LIGUILLA" && (!Number.isInteger(jornadas) || jornadas < 1 || jornadas > 32)) {
      return setError("Las jornadas deben ser un número entero entre 1 y 32.");
    }

    try {
      const payload = { ...form, title: form.title.trim(), game: form.game.trim(), prize: form.prize.trim(), maxParticipants, jornadas: form.mode === "LIGUILLA" ? jornadas : 1 };
      if (editingTournament) await tournamentService.update(editingTournament.id, payload);
      else await tournamentService.create(payload);
      setForm(INITIAL_FORM);
      setEditingTournament(null);
      await load();
      setNotice(editingTournament ? "Torneo actualizado." : "Torneo creado y publicado en Comunidad.");
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
  };

  const handleTournamentImage = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setForm((current) => ({ ...current, image: reader.result }));
    reader.readAsDataURL(file);
  };

  const handleDeleteTournament = async (tournament) => {
    if (!window.confirm(`¿Eliminar el torneo "${tournament.title}"?`)) return;
    try {
      await tournamentService.delete(tournament.id);
      await load();
      setNotice("Torneo eliminado.");
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
  };

  const handleResetTournament = async (tournament) => {
    if (!window.confirm(`¿Reiniciar "${tournament.title}" desde la primera ronda? Se borrarán los resultados.`)) return;
    try {
      await tournamentService.reset(tournament.id);
      await load();
      setNotice("Torneo reiniciado desde la primera ronda.");
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
  };

  const handleProductImage = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setProductForm((current) => ({ ...current, imagen: reader.result }));
    reader.readAsDataURL(file);
  };

  const handleProductSubmit = async (event) => {
    event.preventDefault();
    try {
      const payload = { ...productForm, categoriaId: Number(productForm.categoriaId), precio: Number(productForm.precio), stock: Number(productForm.stock), descuento: Number(productForm.descuento), activo: 1 };
      if (!payload.nombre.trim()) throw new Error("El nombre es obligatorio.");
      if (!Number.isFinite(payload.precio) || payload.precio <= 1000) throw new Error("El precio debe ser mayor que $1.000.");
      if (!Number.isInteger(payload.stock) || payload.stock < 1 || payload.stock > 100) throw new Error("El stock debe estar entre 1 y 100 unidades.");
      if (!Number.isFinite(payload.descuento) || payload.descuento < 0 || payload.descuento > 90) throw new Error("El descuento debe estar entre 0% y 90%.");
      if (editingProduct) await productService.update(editingProduct.id, payload);
      else await productService.create(payload);
      setEditingProduct(null);
      setProductForm({ nombre: "", categoriaId: 1, precio: "", descripcion: "", stock: 0, descuento: 0, tipo: "juego", imagen: "" });
      await load();
      setNotice(editingProduct ? "Producto actualizado." : "Producto creado.");
    } catch (e) { setError(e.response?.data?.error || e.message); }
  };

  const handleDeleteProduct = async (product) => {
    if (!window.confirm(`¿Eliminar el producto "${product.nombre}"?`)) return;
    try {
      await productService.delete(product.id);
      await load();
      setNotice("Producto eliminado.");
    } catch (e) {
      setError(e.response?.data?.error || e.message);
    }
  };

  const currentTabLabel = TABS.find((x) => x[0] === tab)?.[1];
  const currentItems = data[tab] || [];

  return (
    <main className="container section">
      <PageTitle
        eyebrow="LEVEL UP / CENTRO DE CONTROL"
        title="Administración conectada."
      >
        Los datos se cargan desde tus microservicios.
      </PageTitle>

      <div className="admin-grid">
        <aside className="admin-nav">
          {TABS.map(([id, label]) => (
            <button
              type="button"
              className={tab === id ? "selected" : ""}
              key={id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
          <Link to="/perfil">Mi perfil &rarr;</Link>
        </aside>

        <section className="admin-content">
          <ErrorMessage message={error} />

          {tab === "products" ? (
            <>
              <ProductForm value={productForm} categories={categories} editing={editingProduct} onChange={setProductForm} onImage={handleProductImage} onSubmit={handleProductSubmit} onCancel={() => { setEditingProduct(null); setProductForm({ nombre: "", categoriaId: 1, precio: "", descripcion: "", stock: 0, descuento: 0, tipo: "juego", imagen: "" }); }} />
              <h2 className="mt-4">Productos</h2>
              {data.products.map((item) => <article className="panel mb-3" key={item.id}><strong>{item.nombre}</strong><p>{money(price(item))} · stock {item.stock}</p><button className="btn btn-outline-light" type="button" onClick={() => { setEditingProduct(item); setProductForm({ ...item, categoriaId: item.categoriaId || item.categoria?.id || 1 }); }}>Editar producto</button><button className="btn btn-danger ms-2" type="button" onClick={() => handleDeleteProduct(item)}>Eliminar producto</button></article>)}
            </>
          ) : tab === "tournaments" ? (
            <TournamentForm
              value={form}
              onChange={setForm}
              onCreate={handleSaveTournament}
              onImage={handleTournamentImage}
              editing={editingTournament}
              onCancel={() => { setEditingTournament(null); setForm(INITIAL_FORM); }}
            />
          ) : (
            <>
              <h2>{currentTabLabel}</h2>

              {currentItems.map((item) => (
                <article className="panel mb-3" key={item.id}>
                  {tab === "products" && (
                    <>
                      <strong>{item.nombre}</strong>
                      <p>
                        {money(price(item))} &middot; stock {item.stock}
                      </p>
                    </>
                  )}

                  {tab === "users" && (
                    <>
                      <strong>{item.nombre}</strong>
                      <p>
                        {item.correo} &middot; {item.rol}
                      </p>
                      <p className="muted">
                        Dirección: {item.direccion || "No registrada"} · Comuna: {item.comuna || "No registrada"}
                      </p>
                    </>
                  )}

                  {tab === "orders" && (
                    <>
                      <strong>{item.numero || `#${item.id}`}</strong>
                      <p>
                        {item.nombreCliente} &middot; {money(item.total || 0)}
                      </p>
                      <div className="order-detail-list">
                        {(item.detalles || item.items || []).map((detail, index) => (
                          <p key={detail.id || detail.productoId || index}>
                            {detail.nombreProducto || detail.nombre} × {detail.cantidad || detail.quantity} · {money(detail.subtotal || (detail.precioUnitario || detail.unitPrice || 0) * (detail.cantidad || detail.quantity || 0))}
                          </p>
                        ))}
                      </div>
                      <p className="muted">{item.tipoEntrega === "retiro" ? `Retiro: ${item.sucursalRetiro || "Sucursal"}` : `Entrega: ${item.calleEntrega || item.direccionEntrega || "Dirección no informada"}${item.numeroCalle ? ` ${item.numeroCalle}` : ""}`}</p>
                      <select
                        className="form-select"
                        value={item.estado}
                        onChange={(e) =>
                          updateStatus(
                            orderService.actualizarEstado(item.id, e.target.value)
                          )
                        }
                      >
                        <option value="PENDIENTE">PENDIENTE</option>
                        <option value="CONFIRMADA">CONFIRMADA</option>
                        <option value="EN_PREPARACION">EN_PREPARACION</option>
                        <option value="ENTREGADA">ENTREGADA</option>
                        <option value="CANCELADA">CANCELADA</option>
                      </select>
                    </>
                  )}

                  {tab === "messages" && (
                    <>
                      <strong>{item.asunto}</strong>
                      <p>
                        {item.nombre} &middot; {item.mensaje}
                      </p>
                      <select
                        className="form-select"
                        value={item.estado}
                        onChange={(e) =>
                          updateStatus(
                            communityService.actualizarEstadoMensaje(
                              item.id,
                              e.target.value
                            )
                          )
                        }
                      >
                        <option value="NUEVO">NUEVO</option>
                        <option value="REVISADO">REVISADO</option>
                      </select>
                    </>
                  )}

                  {tab === "reservations" && (
                    <>
                      <strong>{item.evento?.titulo || "Reserva"}</strong>
                      <p>
                        {item.nombreContacto} &middot; {item.personas} personas
                      </p>
                      <select
                        className="form-select"
                        value={item.estado}
                        onChange={(e) =>
                          updateStatus(
                            communityService.actualizarEstadoReserva(
                              item.id,
                              e.target.value
                            )
                          )
                        }
                      >
                        <option value="PENDIENTE">PENDIENTE</option>
                        <option value="CONFIRMADA">CONFIRMADA</option>
                        <option value="CANCELADA">CANCELADA</option>
                      </select>
                    </>
                  )}
                </article>
              ))}

              {!currentItems.length && <p className="muted">Sin registros.</p>}
            </>
          )}
          {tab === "tournaments" && <section className="mt-4"><h2>Torneos existentes</h2>{data.tournaments.map((tournament) => <article className="panel mb-3" key={tournament.id}><strong>{tournament.title}</strong><p>{tournament.game} · {tournament.date}</p><p className="muted">Premio: {tournament.prize || tournament.premio || "Sin premio definido"}</p><button className="btn btn-outline-light" type="button" onClick={() => { setEditingTournament(tournament); setForm({ title: tournament.title || "", game: tournament.game || "", mode: tournament.mode || tournament.modalidad || "LIGUILLA", maxParticipants: tournament.maxParticipants || 8, date: tournament.date || "", image: tournament.image || tournament.imagen || "valorant.png", prize: tournament.prize || tournament.premio || "" }); }}>Editar torneo</button><button className="btn btn-warning ms-2" type="button" onClick={() => handleResetTournament(tournament)}>Reiniciar fixture</button><button className="btn btn-danger ms-2" type="button" onClick={() => handleDeleteTournament(tournament)}>Eliminar torneo</button></article>)}{!data.tournaments.length && <p className="muted">No hay torneos creados.</p>}</section>}
        </section>
      </div>
    </main>
  );
}

function ProductForm({ value, categories, editing, onChange, onImage, onSubmit, onCancel }) {
  const set = (key, next) => onChange({ ...value, [key]: next });
  return <form className="panel" onSubmit={onSubmit}>
    <h2>{editing ? "Editar producto" : "Agregar producto"}</h2>
    <div className="form-grid">
      <label className="field">Nombre<input className="form-control" value={value.nombre} onChange={(e) => set("nombre", e.target.value)} required /></label>
      <label className="field">Categoría<select className="form-select" value={value.categoriaId} onChange={(e) => set("categoriaId", e.target.value)}>{categories.map((category) => <option key={category.id} value={category.id}>{category.nombre}</option>)}</select></label>
      <label className="field">Precio<input className="form-control" type="number" min="1001" step="1" value={value.precio} onChange={(e) => set("precio", e.target.value)} required /></label>
      <label className="field">Stock<input className="form-control" type="number" min="1" max="100" step="1" value={value.stock} onChange={(e) => set("stock", e.target.value)} required /></label>
      <label className="field">Descuento (%)<input className="form-control" type="number" min="0" max="90" value={value.descuento} onChange={(e) => set("descuento", e.target.value)} /></label>
      <label className="field">Tipo<select className="form-select" value={value.tipo} onChange={(e) => set("tipo", e.target.value)}><option value="juego">Juego</option><option value="cafe">Café</option></select></label>
      <label className="field">Descripción<textarea className="form-control" value={value.descripcion || ""} onChange={(e) => set("descripcion", e.target.value)} /></label>
      <label className="field">Imagen<input className="form-control" type="file" accept="image/*" onChange={(e) => onImage(e.target.files[0])} /><small>También puedes conservar la imagen actual al editar.</small></label>
    </div>
    <button className="btn btn-lime mt-3">{editing ? "Guardar cambios" : "Crear producto"}</button>{editing && <button type="button" className="btn btn-outline-light mt-3 ms-2" onClick={onCancel}>Cancelar</button>}
  </form>;
}

function TournamentForm({ value, onChange, onCreate, onImage, editing, onCancel }) {
  const set = (key, next) => onChange({ ...value, [key]: next });

  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        onCreate();
      }}
    >
      <h2>Crear torneo</h2>
      <p className="muted">El torneo aparecerá inmediatamente en Comunidad.</p>

      <div className="form-grid">
        <label className="field">
          Nombre del torneo:  
          <small> Ejemplo: Level Up Valorant Cup</small>
          <input
            className="form-control"
            value={value.title}
            onChange={(e) => set("title", e.target.value)}
            required
          />
        </label>

        <label className="field">
          Juego:  
          <small> Ejemplo: Valorant, Mario Kart o Catan</small>
          <input
            className="form-control"
            value={value.game}
            onChange={(e) => set("game", e.target.value)}
            required
          />
        </label>

        <label className="field">
          Modalidad:  
          <small> Liguilla = todos contra todos; eliminación = cruces por rondas.</small>
          <select
            className="form-select"
            value={value.mode}
            onChange={(e) => set("mode", e.target.value)}
          >
            <option value="LIGUILLA">Liguilla</option>
            <option value="ELIMINACION">Fixture de eliminación</option>
          </select>
        </label>

        <label className="field">
          Máximo de jugadores:  
          <small> Usa un número entre 2 y 32.</small>
          <input
            className="form-control"
            type="number"
            min="2"
            max="32"
            value={value.maxParticipants}
            onChange={(e) => set("maxParticipants", e.target.value)}
            required
          />
        </label>

        <label className="field">
          Fecha:  
          <small> Día en que se realizará el torneo.</small>
          <input
            className="form-control"
            type="date"
            value={value.date}
            onChange={(e) => set("date", e.target.value)}
            required
          />
        </label>

        {value.mode === "LIGUILLA" && <label className="field">
          Número de jornadas:
          <small>Cuántas fechas tendrá la liguilla. Se mostrarán como Jornada 1, Jornada 2, etc.</small>
          <input className="form-control" type="number" min="1" max="32" value={value.jornadas} onChange={(e) => set("jornadas", e.target.value)} required />
        </label>}

        <label className="field">
          Portada / imagen:  
          <small>
             Nombre de un archivo dentro de public/img, por ejemplo valorant.png.
          </small>
          <input
            className="form-control"
            value={value.image}
            onChange={(e) => set("image", e.target.value)}
            placeholder="valorant.png o una URL"
          />
          <input className="form-control mt-2" type="file" accept="image/*" onChange={(e) => onImage(e.target.files[0])} />
        </label>

        <label className="field">
          Premio:
          <small>Texto que verán los participantes, por ejemplo: Gift card de $50.000.</small>
          <input className="form-control" value={value.prize} onChange={(e) => set("prize", e.target.value)} required />
        </label>
      </div>

      <button className="btn btn-lime mt-3">{editing ? "Guardar cambios" : "Crear torneo"}</button>
      {editing && <button type="button" className="btn btn-outline-light mt-3 ms-2" onClick={onCancel}>Cancelar</button>}
    </form>
  );
}
