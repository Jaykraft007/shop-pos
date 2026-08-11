import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { prisma } from './prisma';

async function main() {
  const username = 'admin';
  const password = 'admin123'; // change immediately after first login

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    console.log('Admin user already exists, skipping.');
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.user.create({
    data: { name: 'Shop Owner', username, passwordHash, role: Role.ADMIN },
  });

  console.log('Seeded admin user:');
  console.log(`  username: ${username}`);
  console.log(`  password: ${password}`);
  console.log('Log in and create/change credentials immediately.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
