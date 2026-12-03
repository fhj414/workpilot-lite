import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { createApplication } from './bootstrap.js';

const app = await createApplication();
const configService = app.get(ConfigService);
await app.listen(configService.getOrThrow<number>('API_PORT'));
