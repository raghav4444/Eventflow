import { createApp } from '../server/src/app';
import { secret } from '../server/src/modules/auth';

secret();

export default createApp();
