"""Numerical utilities; no dataset or claimed model results."""
from math import isfinite, sqrt


def regression_errors(actual: list[float], predicted: list[float]) -> dict[str, float]:
    if not actual or len(actual) != len(predicted):
        raise ValueError("Equal, non-empty observed and predicted values are required")
    if not all(isfinite(value) for value in actual + predicted):
        raise ValueError("All values must be finite")
    errors = [prediction - observation for observation, prediction in zip(actual, predicted)]
    return {
        "mae": sum(abs(error) for error in errors) / len(errors),
        "rmse": sqrt(sum(error ** 2 for error in errors) / len(errors)),
    }


def percentile95(values):
    from math import ceil
    return sorted(values)[max(0,ceil(len(values)*.95)-1)] if values else None


def improvement_pass(candidate,baseline,margin):
    return all(candidate[key]<baseline[key] and candidate[key]<=baseline[key]*(1-margin) for key in ("mae","rmse"))
