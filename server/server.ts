import express from 'express';
import pg from 'pg';
import cors from 'cors';
import { Parser, exporter } from '@dbml/core';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const { Pool } = pg;

app.post('/api/extract-schema', async (req: any, res: any) => {
  const { connectionString } = req.body;

  if (!connectionString) {
    return res.status(400).json({ error: 'Connection string is required' });
  }

  const pool = new Pool({ connectionString });

  try {
    // Query to get table information from information_schema
    const tablesQuery = `
      SELECT 
        table_name, 
        column_name, 
        data_type, 
        is_nullable, 
        column_default
      FROM information_schema.columns 
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position;
    `;

    const constraintsQuery = `
      SELECT
        tc.table_name, 
        kcu.column_name, 
        tc.constraint_type,
        ccu.table_name AS foreign_table_name,
        ccu.column_name AS foreign_column_name
      FROM 
        information_schema.table_constraints AS tc 
        JOIN information_schema.key_column_usage AS kcu
          ON tc.constraint_name = kcu.constraint_name
          AND tc.table_schema = kcu.table_schema
        LEFT JOIN information_schema.constraint_column_usage AS ccu
          ON ccu.constraint_name = tc.constraint_name
          AND ccu.table_schema = tc.table_schema
      WHERE tc.table_schema = 'public';
    `;

    const tablesResult = await pool.query(tablesQuery);
    const constraintsResult = await pool.query(constraintsQuery);

    await pool.end();

    // Convert result to DBML (Simplified conversion)
    let dbml = '';
    const tables: any = {};

    tablesResult.rows.forEach((row: any) => {
      if (!tables[row.table_name]) {
        tables[row.table_name] = { name: row.table_name, columns: [] };
      }
      tables[row.table_name].columns.push({
        name: row.column_name,
        type: row.data_type,
        nullable: row.is_nullable === 'YES'
      });
    });

    Object.values(tables).forEach((table: any) => {
      dbml += `Table ${table.name} {\n`;
      table.columns.forEach((col: any) => {
        const pk = constraintsResult.rows.find((c: any) => c.table_name === table.name && c.column_name === col.name && c.constraint_type === 'PRIMARY KEY');
        dbml += `  ${col.name} ${col.type}${pk ? ' [primary key]' : ''}\n`;
      });
      dbml += `}\n\n`;
    });

    constraintsResult.rows.forEach((row: any) => {
      if (row.constraint_type === 'FOREIGN KEY') {
        dbml += `Ref: ${row.table_name}.${row.column_name} > ${row.foreign_table_name}.${row.foreign_column_name}\n`;
      }
    });

    res.json({ dbml });
  } catch (err: any) {
    console.error(err);
    res.status(500).json({ error: 'Failed to extract schema', details: err.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
