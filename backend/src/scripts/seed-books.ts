/**
 * Optional seed catalog. Inserts a small set of real books with physical copies.
 * It never creates fake users, fake transactions or fake statistics.
 * Existing ISBNs are skipped, so it is safe to run more than once.
 */
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { runMigrations } from '../db/migrate.js';
import { pool } from '../db/pool.js';

interface SeedBook {
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  year: number;
  dewey: string;
  description: string;
  price: number;
  copies: number;
}

const BOOKS: SeedBook[] = [
  { isbn: '9780140449136', title: 'The Odyssey', author: 'Homer', publisher: 'Penguin Classics', year: 2003, dewey: '800', description: 'The epic journey of Odysseus home to Ithaca.', price: 420, copies: 3 },
  { isbn: '9780061120084', title: 'To Kill a Mockingbird', author: 'Harper Lee', publisher: 'Harper Perennial', year: 2006, dewey: '800', description: 'A courtroom drama about justice and conscience in the American South.', price: 395, copies: 4 },
  { isbn: '9780141439518', title: 'Pride and Prejudice', author: 'Jane Austen', publisher: 'Penguin Classics', year: 2002, dewey: '800', description: 'Elizabeth Bennet and Mr Darcy in Regency England.', price: 350, copies: 2 },
  { isbn: '9780553380163', title: 'A Brief History of Time', author: 'Stephen Hawking', publisher: 'Bantam', year: 1998, dewey: '500', description: 'From the Big Bang to black holes, for general readers.', price: 540, copies: 3 },
  { isbn: '9780062316097', title: 'Sapiens: A Brief History of Humankind', author: 'Yuval Noah Harari', publisher: 'Harper', year: 2015, dewey: '900', description: 'How Homo sapiens came to shape the planet.', price: 620, copies: 5 },
  { isbn: '9780143124177', title: 'The Sixth Extinction', author: 'Elizabeth Kolbert', publisher: 'Picador', year: 2015, dewey: '500', description: 'Field reporting on mass extinctions past and present.', price: 480, copies: 2 },
  { isbn: '9780132350884', title: 'Clean Code', author: 'Robert C. Martin', publisher: 'Prentice Hall', year: 2008, dewey: '600', description: 'A handbook of agile software craftsmanship.', price: 1250, copies: 3 },
  { isbn: '9780262033848', title: 'Introduction to Algorithms', author: 'Thomas H. Cormen et al.', publisher: 'MIT Press', year: 2009, dewey: '000', description: 'The standard reference on algorithms and data structures.', price: 1890, copies: 2 },
  { isbn: '9780201616224', title: 'The Pragmatic Programmer', author: 'Andrew Hunt, David Thomas', publisher: 'Addison-Wesley', year: 1999, dewey: '000', description: 'Practical advice for software developers.', price: 1120, copies: 2 },
  { isbn: '9789740314449', title: 'ฟิสิกส์พื้นฐาน', author: 'สถาบันส่งเสริมการสอนวิทยาศาสตร์และเทคโนโลยี', publisher: 'สสวท.', year: 2018, dewey: '500', description: 'หนังสือเรียนฟิสิกส์พื้นฐานสำหรับผู้เริ่มต้น.', price: 260, copies: 6 },
  { isbn: '9786161800001', title: 'ประวัติศาสตร์ไทยร่วมสมัย', author: 'ชาญวิทย์ เกษตรศิริ', publisher: 'มูลนิธิโครงการตำราสังคมศาสตร์', year: 2016, dewey: '900', description: 'ประวัติศาสตร์ไทยตั้งแต่รัชกาลที่ 5 ถึงปัจจุบัน.', price: 450, copies: 3 },
  { isbn: '9786161800002', title: 'ปรัชญาเบื้องต้น', author: 'วิทย์ วิศทเวทย์', publisher: 'จุฬาลงกรณ์มหาวิทยาลัย', year: 2015, dewey: '100', description: 'ความรู้พื้นฐานทางปรัชญาสำหรับผู้อ่านทั่วไป.', price: 320, copies: 4 },
  { isbn: '9786161800003', title: 'ไวยากรณ์英語สำหรับคนไทย', author: 'ฝ่ายวิชาการ', publisher: 'สำนักพิมพ์ภาษา', year: 2020, dewey: '400', description: 'หลักไวยากรณ์ภาษาอังกฤษอธิบายด้วยภาษาไทย.', price: 280, copies: 5 },
  { isbn: '9786161800004', title: 'ศิลปะการออกแบบ', author: 'เลอสม สถาปิตานนท์', publisher: 'สำนักพิมพ์ศิลปะ', year: 2019, dewey: '700', description: 'หลักการออกแบบและองค์ประกอบศิลป์.', price: 590, copies: 2 },
];

async function main(): Promise<void> {
  await runMigrations();
  const [categoryRows] = await pool.query<RowDataPacket[]>('SELECT id, dewey_code FROM book_categories');
  const categoryByDewey = new Map(categoryRows.map((row) => [String(row.dewey_code), Number(row.id)]));

  let inserted = 0;
  for (const book of BOOKS) {
    const categoryId = categoryByDewey.get(book.dewey);
    if (!categoryId) {
      console.warn(`Skipping "${book.title}": category ${book.dewey} does not exist`);
      continue;
    }
    const [existing] = await pool.query<RowDataPacket[]>('SELECT id FROM books WHERE isbn = ?', [book.isbn]);
    if (existing[0]) continue;

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.query<ResultSetHeader>(
        `INSERT INTO books (isbn, title, author, publisher, published_year, category_id, description, price, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`,
        [book.isbn, book.title, book.author, book.publisher, book.year, categoryId, book.description, book.price],
      );
      const bookId = result.insertId;
      for (let i = 1; i <= book.copies; i += 1) {
        await conn.query('INSERT INTO book_copies (book_id, copy_code) VALUES (?, ?)', [
          bookId,
          `CP-${bookId}-${String(i).padStart(4, '0')}`,
        ]);
      }
      await conn.commit();
      inserted += 1;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }
  console.log(`[seed] inserted ${inserted} book(s); ${BOOKS.length - inserted} skipped`);
}

main()
  .then(async () => {
    await pool.end();
  })
  .catch(async (error) => {
    console.error('[seed] failed', error);
    await pool.end().catch(() => undefined);
    process.exit(1);
  });
