def safe_float(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None
