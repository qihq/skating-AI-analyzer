import {cp} from 'node:fs/promises';
await cp(new URL('./launch/',import.meta.url),new URL('../../deliverables/family-studio/',import.meta.url),{recursive:true});
