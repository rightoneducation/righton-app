import { getInputFiles } from './preprocessing/load-input-file';

export const main = async (): Promise<void> => {
    getInputFiles();
    console.log( 'Eneojo' );


};


main().catch( ( error: unknown ) => {
    console.error( 'Open-response pipeline failed:', error );
    process.exitCode = 1;
} );
