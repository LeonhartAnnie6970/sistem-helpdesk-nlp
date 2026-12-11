import mysql from "mysql2/promise"

const isProduction = process.env.NODE_ENV === "production"

if (isProduction && (!process.env.DB_HOST || !process.env.DB_USER || !process.env.DB_NAME)) {
  throw new Error("Database environment variables (DB_HOST, DB_USER, DB_NAME) must be set in production")
}

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "sistem_helpdesk_nlp",
  waitForConnections: true,
  connectionLimit: isProduction ? 3 : 10,
  queueLimit: 0,
  connectTimeout: 10000,
  ssl: isProduction ? { rejectUnauthorized: true } : undefined,
})

export async function query(sql: string, values?: any[]) {
  const connection = await pool.getConnection()
  try {
    const [results] = await connection.execute(sql, values)
    return results
  } finally {
    connection.release()
  }
}

export default pool
