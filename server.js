const express = require("express");
const cors = require("cors");
const sqlite3 = require("sqlite3").verbose();
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Crea automáticamente el archivo de base de datos local sin usuario ni contraseña
const dbPath = path.join(__dirname, "ecoo_hogar.db");
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) console.error("Error abriendo SQLite:", err.message);
  else console.log("Base de datos SQLite lista en:", dbPath);
});

function runAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function allAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function getAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

// Creación automática de tablas relacionales al iniciar
db.serialize(() => {
  db.run("PRAGMA foreign_keys = ON;");

  db.run(`
    CREATE TABLE IF NOT EXISTS usuarios_sesion (
      id_usuario INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      edad INTEGER NOT NULL,
      tema_visual TEXT NOT NULL,
      utilidad_activa TEXT NOT NULL,
      fecha_registro DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS espacios (
      id_espacio INTEGER PRIMARY KEY AUTOINCREMENT,
      id_usuario INTEGER NULL,
      nombre_espacio TEXT NOT NULL,
      tipo_espacio TEXT NOT NULL,
      fecha_creacion DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id_usuario) REFERENCES usuarios_sesion(id_usuario) ON DELETE SET NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS registros_agua (
      id_agua INTEGER PRIMARY KEY AUTOINCREMENT,
      id_espacio INTEGER NOT NULL,
      banos INTEGER NOT NULL DEFAULT 1,
      cantidad_personas INTEGER NOT NULL DEFAULT 1,
      dias_uso_semana INTEGER NOT NULL DEFAULT 7,
      tarifa_m3 REAL NOT NULL DEFAULT 22,
      consumo_mensual_lts REAL NOT NULL DEFAULT 0,
      ahorro_mensual_lts REAL NOT NULL DEFAULT 0,
      ahorro_dinero_mes REAL NOT NULL DEFAULT 0,
      fecha_registro DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id_espacio) REFERENCES espacios(id_espacio) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS registros_residuos (
      id_residuo INTEGER PRIMARY KEY AUTOINCREMENT,
      id_espacio INTEGER NOT NULL,
      num_alumnos_visitantes INTEGER NOT NULL DEFAULT 0,
      num_personal INTEGER NOT NULL DEFAULT 0,
      asistencia_pct REAL NOT NULL DEFAULT 85,
      dias_semana INTEGER NOT NULL DEFAULT 7,
      dias_extra_mes INTEGER NOT NULL DEFAULT 0,
      asistencia_extra_pct REAL NOT NULL DEFAULT 50,
      dias_grupo TEXT DEFAULT 'Lun,Mar,Mié,Jue,Vie',
      pct_dias_especiales REAL DEFAULT 40,
      inversion_inicial REAL NOT NULL DEFAULT 0,
      uso_principal TEXT NOT NULL DEFAULT 'venta_acopio',
      meta_separacion_pct INTEGER NOT NULL DEFAULT 15,
      total_semanal_kg REAL NOT NULL DEFAULT 0,
      pet_semanal_kg REAL NOT NULL DEFAULT 0,
      total_mensual_kg REAL NOT NULL DEFAULT 0,
      total_anual_kg REAL NOT NULL DEFAULT 0,
      ingreso_estimado_mes REAL NOT NULL DEFAULT 0,
      fecha_registro DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id_espacio) REFERENCES espacios(id_espacio) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS dispositivos_espacio (
      id_dispositivo INTEGER PRIMARY KEY AUTOINCREMENT,
      id_residuo INTEGER NOT NULL,
      nombre_equipo TEXT NOT NULL,
      estado TEXT NOT NULL DEFAULT 'sirve',
      costo REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (id_residuo) REFERENCES registros_residuos(id_residuo) ON DELETE CASCADE
    )
  `);
});

// GET /api/admin/join?tipoJoin=LEFT o INNER
app.get("/api/admin/join", async (req, res) => {
  try {
    const tipoJoin = req.query.tipoJoin === "INNER" ? "INNER JOIN" : "LEFT JOIN";
    const sql = `
      SELECT
        e.id_espacio AS id,
        e.nombre_espacio AS nombre,
        e.tipo_espacio AS tipo,
        COALESCE(r.asistencia_pct, 0) AS asistenciaPct,
        COALESCE(r.dias_extra_mes, 0) AS diasExtraMes,
        COALESCE(r.num_alumnos_visitantes, 0) AS alumnos,
        COALESCE(r.num_personal, 0) AS personal,
        COALESCE(r.total_semanal_kg, 0) AS totalSemanalKg,
        COALESCE(r.pet_semanal_kg, 0) AS petSemanalKg,
        COALESCE(r.total_mensual_kg, 0) AS totalMensualKg,
        COALESCE(r.total_anual_kg, 0) AS totalAnualKg,
        COALESCE(r.inversion_inicial, 0) + COALESCE(SUM(d.costo), 0) AS inversionTotal,
        COALESCE(r.ingreso_estimado_mes, 0) AS ingresoEstimadoMes,
        COALESCE(a.consumo_mensual_lts, 0) AS aguaConsumoMensualLts,
        COALESCE(a.ahorro_mensual_lts, 0) AS aguaAhorroMensualLts,
        COALESCE(a.ahorro_dinero_mes, 0) AS aguaAhorroDineroMes,
        COALESCE(r.fecha_registro, a.fecha_registro, e.fecha_creacion) AS fechaRegistro,
        COUNT(DISTINCT CASE WHEN d.estado = 'sirve' THEN d.id_dispositivo END) AS dispSirvenCount,
        COUNT(DISTINCT d.id_dispositivo) AS totalDispositivos,
        CASE
          WHEN r.id_residuo IS NOT NULL AND a.id_agua IS NOT NULL THEN 'MATCH (Agua + Residuos)'
          WHEN r.id_residuo IS NOT NULL THEN 'LEFT (Solo Residuos)'
          ELSE 'Solo Agua'
        END AS estadoJoin
      FROM espacios e
      ${tipoJoin} registros_residuos r ON e.id_espacio = r.id_espacio
      ${tipoJoin} registros_agua a ON e.id_espacio = a.id_espacio
      LEFT JOIN dispositivos_espacio d ON r.id_residuo = d.id_residuo
      GROUP BY e.id_espacio
      ORDER BY e.fecha_creacion DESC
    `;
    const rows = await allAsync(sql);
    res.json(rows);
  } catch (err) {
    console.error("Error en JOIN SQLite:", err);
    res.status(500).json({ error: "Error al consultar JOIN en SQLite" });
  }
});

// POST /api/sesion
app.post("/api/sesion", async (req, res) => {
  try {
    const { nombre, edad, temaVisual, utilidad } = req.body;
    const r = await runAsync(
      "INSERT INTO usuarios_sesion (nombre, edad, tema_visual, utilidad_activa) VALUES (?, ?, ?, ?)",
      [nombre, Number(edad) || 18, temaVisual || "theme-adult", utilidad || "ambos"]
    );
    res.status(201).json({ ok: true, idUsuario: r.lastID });
  } catch (err) {
    console.error("Error guardando sesión:", err);
    res.status(500).json({ error: "Error al guardar sesión" });
  }
});

// POST /api/residuos
app.post("/api/residuos", async (req, res) => {
  try {
    const {
      idUsuario = null, nombre, tipo, alumnos = 0, personal = 0,
      asistenciaPct = 85, diasSemana = 7, diasExtraMes = 0, asistenciaExtraPct = 50,
      diasGrupo = [], pctAlumnosDiasEspeciales = 40, inversionInicial = 0,
      usoPrincipal = "venta_acopio", metaSeparacionPct = 15, calculos = {}, dispositivos = []
    } = req.body;

    let esp = await getAsync("SELECT id_espacio FROM espacios WHERE LOWER(nombre_espacio) = LOWER(?) LIMIT 1", [nombre]);
    let idEspacio;
    if (esp) {
      idEspacio = esp.id_espacio;
      await runAsync("UPDATE espacios SET tipo_espacio = ? WHERE id_espacio = ?", [tipo, idEspacio]);
    } else {
      const insEsp = await runAsync(
        "INSERT INTO espacios (id_usuario, nombre_espacio, tipo_espacio) VALUES (?, ?, ?)",
        [idUsuario, nombre, tipo]
      );
      idEspacio = insEsp.lastID;
    }

    const fechaRegRes = fechaRegistro || new Date().toISOString();
    const insRes = await runAsync(
      `INSERT INTO registros_residuos (
        id_espacio, num_alumnos_visitantes, num_personal, asistencia_pct,
        dias_semana, dias_extra_mes, asistencia_extra_pct, dias_grupo,
        pct_dias_especiales, inversion_inicial, uso_principal, meta_separacion_pct,
        total_semanal_kg, pet_semanal_kg, total_mensual_kg, total_anual_kg, ingreso_estimado_mes, fecha_registro
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        idEspacio, Number(alumnos) || 0, Number(personal) || 0, Number(asistenciaPct) || 85,
        Number(diasSemana) || 7, Number(diasExtraMes) || 0, Number(asistenciaExtraPct) || 50,
        Array.isArray(diasGrupo) ? diasGrupo.join(",") : String(diasGrupo || ""),
        Number(pctAlumnosDiasEspeciales) || 40, Number(inversionInicial) || 0,
        usoPrincipal, Number(metaSeparacionPct) || 15,
        Number(calculos.totalSemana) || 0, Number(calculos.petSemana) || 0,
        Number(calculos.totalMes) || 0, Number(calculos.totalAno) || 0,
        Number(calculos.ingresoEstimadoMes) || 0, fechaRegRes
      ]
    );

    for (const d of dispositivos) {
      await runAsync(
        "INSERT INTO dispositivos_espacio (id_residuo, nombre_equipo, estado, costo) VALUES (?, ?, ?, ?)",
        [insRes.lastID, d.nombre, d.estado || "sirve", Number(d.costo) || 0]
      );
    }

    res.status(201).json({ ok: true, idEspacio, idResiduo: insRes.lastID });
  } catch (err) {
    console.error("Error guardando residuos SQLite:", err);
    res.status(500).json({ error: "Error al guardar residuos" });
  }
});

// POST /api/agua
app.post("/api/agua", async (req, res) => {
  try {
    const {
      idUsuario = null, nombreEspacio, tipoEspacio = "hogar",
      banos = 1, personas = 1, diasSemana = 7, tarifaM3 = 22,
      consumoMensualLts = 0, ahorroMensualLts = 0, ahorroDineroMes = 0
    } = req.body;

    let esp = await getAsync("SELECT id_espacio FROM espacios WHERE LOWER(nombre_espacio) = LOWER(?) LIMIT 1", [nombreEspacio]);
    const idEspacio = esp
      ? esp.id_espacio
      : (await runAsync("INSERT INTO espacios (id_usuario, nombre_espacio, tipo_espacio) VALUES (?, ?, ?)", [idUsuario, nombreEspacio, tipoEspacio])).lastID;

    const fechaReg = fechaRegistro || new Date().toISOString();
    const insAgua = await runAsync(
      `INSERT INTO registros_agua (
        id_espacio, banos, cantidad_personas, dias_uso_semana,
        tarifa_m3, consumo_mensual_lts, ahorro_mensual_lts, ahorro_dinero_mes, fecha_registro
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [idEspacio, Number(banos) || 1, Number(personas) || 1, Number(diasSemana) || 7, Number(tarifaM3) || 22, Number(consumoMensualLts) || 0, Number(ahorroMensualLts) || 0, Number(ahorroDineroMes) || 0, fechaReg]
    );

    res.status(201).json({ ok: true, idEspacio, idAgua: insAgua.lastID });
  } catch (err) {
    console.error("Error guardando agua SQLite:", err);
    res.status(500).json({ error: "Error al guardar agua" });
  }
});

// DELETE /api/espacios/:id
app.delete("/api/espacios/:id", async (req, res) => {
  try {
    await runAsync("DELETE FROM espacios WHERE id_espacio = ?", [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error("Error eliminando espacio:", err);
    res.status(500).json({ error: "Error al eliminar espacio" });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Servidor Ecoo Hogar (Node.js + SQLite) activo en http://localhost:${PORT}`);
});
