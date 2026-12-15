const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const getStringProperty = (source: unknown, key: string): string | undefined => {
  if (!isRecord(source)) {
    return undefined;
  }

  const value = source[key];
  return typeof value === "string" && value.trim() ? value : undefined;
};

export const getApiErrorMessage = (error: unknown, fallback = "Something went wrong") => {
  if (isRecord(error)) {
    const responseMessage = getStringProperty(error.response, "message");
    if (responseMessage) {
      return responseMessage;
    }

    const responseDataMessage = isRecord(error.response)
      ? getStringProperty(error.response.data, "message")
      : undefined;

    if (responseDataMessage) {
      return responseDataMessage;
    }

    const responseDataErrorMessage = isRecord(error.response) && isRecord(error.response.data)
      ? getStringProperty(error.response.data.error, "message")
      : undefined;

    if (responseDataErrorMessage) {
      return responseDataErrorMessage;
    }
  }

  const directMessage = getStringProperty(error, "message");
  if (directMessage) {
    return directMessage;
  }

  const nestedErrorMessage = isRecord(error)
    ? getStringProperty(error.error, "message")
    : undefined;

  if (nestedErrorMessage) {
    return nestedErrorMessage;
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return fallback;
};

export const getApiErrorCode = (error: unknown): string | undefined => {
  if (!isRecord(error)) return undefined;

  const directCode = getStringProperty(error, "code");
  if (directCode) return directCode;

  if (isRecord(error.error)) {
    const nestedCode = getStringProperty(error.error, "code");
    if (nestedCode) return nestedCode;
  }

  if (isRecord(error.response)) {
    const responseCode = getStringProperty(error.response, "code");
    if (responseCode) return responseCode;

    if (isRecord(error.response.data)) {
      const responseDataCode = getStringProperty(error.response.data, "code");
      if (responseDataCode) return responseDataCode;

      if (isRecord(error.response.data.error)) {
        return getStringProperty(error.response.data.error, "code");
      }
    }
  }

  return undefined;
};
