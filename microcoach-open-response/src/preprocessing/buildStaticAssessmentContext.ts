import { StaticContextPdfs } from './buildStaticAssessmentContext.types';

const extractWithMathPix = async ( pdf: Buffer ): Promise<void> => {

};

const extractWithOpenSourceOcrModel = async ( pdf: Buffer ): Promise<void> => {

};


export const buildStaticAssessmentContext = async ( {
    questionPDF
    , answerPDF
    , rubricPDF
    , pedagogicalInformationPDF
}: StaticContextPdfs ): Promise<void> => {

    try {

        const pdfs = [
            questionPDF
            , answerPDF
            , rubricPDF
            , pedagogicalInformationPDF
        ];

        await Promise.all(
            pdfs.map( ( pdf ) => extractWithMathPix( pdf ) )
        );


    } catch ( err ) {
        console.error( err, 'Could not build static context at ___' );
        throw err;
    }


};
