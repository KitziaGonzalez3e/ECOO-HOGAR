# Ecoo Hogar · Node.js + SQLite (Sin contraseñas)

Este paquete ya viene configurado con **SQLite**, por lo que **no necesitas instalar MySQL ni configurar usuarios o contraseñas**. Al arrancar el servidor, se crea automáticamente el archivo `ecoo_hogar.db` con todas las tablas y relaciones.

## Pasos para ejecutar

1. Abre una terminal dentro de esta carpeta y ejecuta:
```bash
npm install
npm start
```
2. Abre en tu navegador:
   `http://localhost:3000/ecoohogarproy.html`

## Qué incluye
- `server.js`: API en Node.js + Express con SQLite y consultas `LEFT JOIN` / `INNER JOIN`.
- `public/ecoohogarproy.html`: Interfaz conectada a la base de datos y con selector de JOIN en el Panel Admin.
- `package.json`: Dependencias (`express`, `cors`, `sqlite3`).
