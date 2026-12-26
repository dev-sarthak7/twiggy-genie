import { DEMO_ACCOUNTS } from '../src/lib/demo-accounts';
import { signupInput } from '../src/server/contracts';
import { connect } from '../src/server/db/client';
import { seedCatalogue } from '../src/server/db/seed';
import { DomainError } from '../src/server/domain/errors';
import { signUp } from '../src/server/services/auth';

const connection = connect();
try {
  await connection.migrate();
  const counts = await seedCatalogue(connection.db);
  console.log(`Database ready: ${counts?.restaurants} restaurants, ${counts?.dishes} dishes`);

  for (const account of DEMO_ACCOUNTS) {
    try {
      await signUp(connection.db, signupInput.parse(account));
      console.log(`Created demo account ${account.email}`);
    } catch (error) {
      const exists = error instanceof DomainError && error.code === 'EMAIL_TAKEN';
      if (!exists) throw error;
    }
  }
} finally {
  await connection.close();
}
