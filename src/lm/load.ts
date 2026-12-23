/** Every caller gets a language model of its own, because a model keeps what it has read. */
import { modelFiles } from './files';
import { SiteLm } from './model';

export const loadModel = async (): Promise<SiteLm> => new SiteLm(...(await modelFiles()));
