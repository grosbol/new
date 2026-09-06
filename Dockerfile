FROM ubuntu:latest

ENV DEBIAN_FRONTEND=noninteractive
ENV TZ=Etc/UTC
ENV LANG=C.UTF-8
ENV LC_ALL=C.UTF-8

RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        wget \
        git \
        vim \
        nano \
        build-essential \
        sudo \
        openssh-client \
        gnupg \
        locales \
        tzdata \
        unzip \
        zip \
        jq \
        less \
        man-db \
    && locale-gen en_US.UTF-8 \
    && rm -rf /var/lib/apt/lists/*

ARG USERNAME=dev
ARG USER_UID=1000
ARG USER_GID=$USER_UID

# Newer Ubuntu base images ship a default non-root user/group at UID/GID 1000.
# Free that UID/GID (if taken) before creating the dev user so the build is
# reproducible across base-image versions.
RUN if existing_user="$(getent passwd $USER_UID | cut -d: -f1)" && [ -n "$existing_user" ]; then \
        userdel -r "$existing_user" 2>/dev/null || true; \
    fi \
    && if existing_group="$(getent group $USER_GID | cut -d: -f1)" && [ -n "$existing_group" ]; then \
        groupdel "$existing_group" 2>/dev/null || true; \
    fi \
    && groupadd --gid $USER_GID $USERNAME \
    && useradd --uid $USER_UID --gid $USER_GID -m -s /bin/bash $USERNAME \
    && echo "$USERNAME ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/$USERNAME \
    && chmod 0440 /etc/sudoers.d/$USERNAME

USER $USERNAME
WORKDIR /home/$USERNAME

CMD ["/bin/bash"]
