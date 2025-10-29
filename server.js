require("dotenv").config();
const express = require("express");
const cors = require("cors");
const sql = require("mssql");
const winston = require("winston");

const app = express();
const host = "0.0.0.0";
const port = 3090;

// Enable CORS
app.use(cors());

// Set up winston logger
const logger = winston.createLogger({
  level: "info",
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      ),
    }),
    new winston.transports.File({ filename: "combined.log" }),
  ],
});

// Set up SQL Server connection
const config = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  server: process.env.DB_SERVER,
  database: process.env.DB_DATABASE,
  options: {
    encrypt: false, // For SSL encryption (optional)
    trustServerCertificate: false, // Skip SSL certificate validation (for local/self-signed certificates)
  },
};

// Route to fetch attendance data with logging
app.get("/attendance", async (req, res) => {
  logger.info("Request received for /attendance");

  try {
    const pool = await sql.connect(config);
    logger.info("Connected to SQL Server");

    const result = await pool
      .request()
      .query("SELECT distinct personName FROM attlog");

    logger.info(`Fetched ${result.recordset.length} records from the database`);

    res.json(result.recordset);
  } catch (err) {
    logger.error("Error fetching data from database: " + err.message);
    res.status(500).send({ message: err.message });
  }
});

// Route to fetch monthly attendance report by name and date range
app.get("/attendance/report", async (req, res) => {
  const { name, fromDate, toDate } = req.query;

  logger.info(
    `Request received for /attendance/report - Name: ${name}, From: ${fromDate}, To: ${toDate}`
  );

  if (!name || !fromDate || !toDate) {
    return res.status(400).json({
      message: "Missing required query parameters (name, fromDate, toDate)",
    });
  }

  try {
    const pool = await sql.connect(config);
    logger.info("Connected to SQL Server");

    const query = `
        SELECT 
          deviceName AS Department,
          personName AS Name,
          CONVERT(VARCHAR(10), authDate, 103) AS Date,
          MIN(authTime) AS CheckIn_Time,
          MAX(authTime) AS CheckOut_Time
        FROM Attlog
        WHERE personName = @name
          AND CONVERT(DATE, authDateTime, 103) BETWEEN CONVERT(DATE, @fromDate, 103) AND CONVERT(DATE, @toDate, 103)
        GROUP BY CONVERT(DATE, authDate), deviceName, personName
        ORDER BY CONVERT(DATE, authDate)
      `;

    const result = await pool
      .request()
      .input("name", sql.NVarChar, name)
      .input("fromDate", sql.VarChar, fromDate)
      .input("toDate", sql.VarChar, toDate)
      .query(query);

    logger.info(`Fetched ${result.recordset.length} records for ${name}`);

    res.json(result.recordset);
  } catch (err) {
    logger.error("Error fetching report: " + err.message);
    res.status(500).send({ message: err.message });
  }
});

// Start server
app.listen(port, host, () => {
  logger.info(`Server is running on http://${host}:${port}`);
});
