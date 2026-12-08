import { readFile } from 'node:fs/promises';
import { InputFiles } from '../types/load-input-file.types';
import { resolve } from 'node:path';

export const getInputFiles = async ( documentsDirectory: string ): Promise<InputFiles> => {
    // Lets keep some input files seperate for now.
    try {
        const [
            questionPDF
            , teacherAnswerKeyPDF
            , studentResponsesPDF
            , rubricPDF
            , pedagogicalInformationPDF
        ] = await Promise.all( [
            readFile( resolve( documentsDirectory, 'question.pdf' ) )
            , readFile( resolve( documentsDirectory, 'teacher-answer-key.pdf' ) )
            , readFile( resolve( documentsDirectory, 'student-responses.pdf' ) )
            , readFile( resolve( documentsDirectory, 'rubric.pdf' ) )
            , readFile( resolve( documentsDirectory, 'pedagogical-information.pdf' ) )
        ] );

        return {
            questionPDF
            , teacherAnswerKeyPDF
            , studentResponsesPDF
            , rubricPDF
            , pedagogicalInformationPDF
        };

    } catch ( err ) {

        console.error( 'Could not get input files', err );
        throw err;
    }

};
