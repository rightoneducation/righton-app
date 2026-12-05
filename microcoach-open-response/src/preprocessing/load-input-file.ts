import { readFile } from 'node:fs/promises';
import { InputFiles } from './load-input-file.types';
import { resolve } from 'node:path';

export const getInputFiles = async (): Promise<InputFiles> => {
    // Lets keep some input files seperate for now.
    try {
        const questionPDFPath = resolve( './documents/responses.pdf' );
        const answerPDFPath = resolve( './documents/responses.pdf' );
        const studentResponsesPDFPath = resolve( './documents/responses.pdf' );
        const rubricPDFPath = resolve( './documents/responses.pdf' );
        const pedagogicalInformationPDFPath = resolve( './documents/responses.pdf' );

        const [
            questionPDF
            , answerPDF
            , studentResponsesPDF
            , rubricPDF
            , pedagogicalInformationPDF
        ] = await Promise.all( [
            readFile( questionPDFPath )
            , readFile( answerPDFPath )
            , readFile( studentResponsesPDFPath )
            , readFile( rubricPDFPath )
            , readFile( pedagogicalInformationPDFPath )
        ] );

        return {
            questionPDF
            , answerPDF
            , studentResponsesPDF
            , rubricPDF
            , pedagogicalInformationPDF
        };

    } catch ( err ) {

        console.error( 'Could not get input files', err );
        throw err;
    }

};
