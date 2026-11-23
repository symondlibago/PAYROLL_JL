<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;

/**
 * Base request that keeps validation failures in the same response envelope the
 * rest of the API uses: { success: false, message, errors }.
 *
 * Laravel's default 422 body omits `success`, which would force the frontend to
 * special-case validation errors separately from every other failure.
 *
 * Empty strings posted by untouched form inputs are already turned into null by
 * the global ConvertEmptyStringsToNull middleware, so `nullable|numeric` rules
 * accept them as "not provided".
 */
abstract class ApiFormRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function failedValidation(Validator $validator): void
    {
        throw new HttpResponseException(new JsonResponse([
            'success' => false,
            'message' => 'The submitted data is invalid.',
            'errors' => $validator->errors(),
        ], 422));
    }
}
